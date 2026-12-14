"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  QUESTIONS,
  EMPTY_ANSWERS,
  saveAssessmentAnswers,
  type AssessmentAnswers,
  type QuestionDef,
} from "@/lib/assessment";
import { assessmentAnswersToEvaluationInput } from "@/lib/complianceEngine";
import { supabase } from "@/lib/supabase/client";
import { getUserBusiness } from "@/lib/supabase/queries";
import { IconArrowRight, IconCheckCircle } from "@/components/icons";
import { isValidCacNumber, normalizeCacNumber } from "@/lib/cac";
import { cacNumberTaken, requestCacCheck } from "@/lib/cacLookup";

function validationError(question: QuestionDef, answers: AssessmentAnswers): string | null {
  if (question.type !== "text" || !question.validate) return null;
  const value = answers[question.id];
  if (typeof value !== "string" || value.trim() === "") return null;
  return question.validate(value, answers);
}

function isAnswered(question: QuestionDef, answers: AssessmentAnswers) {
  const value = answers[question.id];
  return typeof value === "string" && value.trim() !== "" && validationError(question, answers) === null;
}

// How long the selected-option highlight is visible before the quiz moves
// on by itself, long enough to register as feedback, short enough not to
// feel laggy.
const AUTO_ADVANCE_DELAY_MS = 320;

export default function AssessmentFlow() {
  const router = useRouter();
  const [answers, setAnswers] = useState<AssessmentAnswers>(EMPTY_ANSWERS);
  const [stepIndex, setStepIndex] = useState(0);
  const [phase, setPhase] = useState<"questions" | "saving" | "results">("questions");
  // Blocks double-clicks/duplicate timers while an auto-advance is pending.
  const [transitioning, setTransitioning] = useState(false);
  // null = not checked yet. A signed-in visitor retaking the assessment
  // already has an account, the "create an account to see your result"
  // gate below only makes sense for an anonymous visitor.
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setIsLoggedIn(!!data.user));
  }, []);

  const visibleQuestions = useMemo(
    () => QUESTIONS.filter((q) => !q.skip || !q.skip(answers)),
    [answers]
  );

  const currentQuestion = visibleQuestions[stepIndex];
  const isLast = stepIndex === visibleQuestions.length - 1;
  const progressPct = Math.round(((stepIndex + 1) / visibleQuestions.length) * 100);

  function applyAnswer(prev: AssessmentAnswers, id: keyof AssessmentAnswers, value: string) {
    const next = { ...prev, [id]: value };
    // Keep data honest: if they now say "no employees", don't keep a
    // stale employee-range answer around.
    if (id === "hasEmployees" && value === "no") {
      next.employeeRange = "";
    }
    // Same for registration: an unregistered business has no legal
    // structure, CAC number or annual return history yet.
    if (id === "registered" && value === "no") {
      next.businessType = "";
      next.cacRegNumber = "";
      next.yearRegistered = "";
      next.cacLastReturn = "";
    }
    if (id === "cacRegNumber") {
      next.cacRegNumber = value.toUpperCase();
    }
    return next;
  }

  function updateAnswer(id: keyof AssessmentAnswers, value: string) {
    setAnswers((prev) => applyAnswer(prev, id, value));
  }

  async function advanceTo(next: AssessmentAnswers) {
    if (!isLast) {
      setStepIndex((i) => i + 1);
      return;
    }

    saveAssessmentAnswers(next);

    if (!isLoggedIn) {
      // Anonymous visitor, no business to save against yet. Results stay
      // gated behind signup/login, same as before.
      setPhase("results");
      return;
    }

    // Already signed in and retaking the assessment: there's no account to
    // create, so update their existing business profile directly instead
    // of showing the "create an account" gate. The dashboard re-runs the
    // compliance engine against whatever is saved here on every load, so
    // writing the profile is enough, no need to duplicate that logic.
    setPhase("saving");
    const { data: authData } = await supabase.auth.getUser();
    const business = authData.user ? await getUserBusiness(supabase, authData.user.id) : null;

    if (!business) {
      // Signed in but never finished onboarding, that flow already
      // prefills from the saved assessment answers.
      router.push("/onboarding");
      return;
    }

    const input = assessmentAnswersToEvaluationInput(next);

    // Keep the number they already have if the new one is invalid or
    // belongs to another business.
    const cacCandidate =
      next.cacRegNumber && isValidCacNumber(next.cacRegNumber, next.businessType)
        ? normalizeCacNumber(next.cacRegNumber)
        : null;
    const cacNumber =
      cacCandidate && !(await cacNumberTaken(supabase, cacCandidate, business.id)) ? cacCandidate : null;

    await supabase
      .from("businesses")
      .update({
        business_type: next.businessType || null,
        rc_bn_number: cacNumber,
        industry: next.industry || null,
        state_of_operation: next.state || null,
        description: next.businessDescription || null,
        operates_in_multiple_states: input.operates_in_multiple_states,
      })
      .eq("id", business.id);

    await supabase
      .from("business_profiles")
      .update({
        is_registered: input.is_registered,
        has_employees: input.has_employees,
        uses_contractors: input.uses_contractors,
        estimated_annual_revenue_band: input.annual_turnover_band,
        vat_filing_status: input.vat_filing_status,
        paye_filing_status: input.paye_filing_status,
        wht_filing_status: input.wht_filing_status,
        cac_last_return_status: input.cac_last_return_status,
        diagnostic_completed_at: new Date().toISOString(),
      })
      .eq("business_id", business.id);

    await requestCacCheck(business.id);
    router.push("/dashboard");
    router.refresh();
  }

  // Cards/select answers are unambiguous the moment they're picked, so the
  // quiz advances on its own instead of waiting for a separate "Continue"
  // click, computing `next` directly (rather than reading the `answers`
  // state var) means the save on the final question always has the answer
  // that was just picked, even though this runs after a delay.
  function selectAndAdvance(id: keyof AssessmentAnswers, value: string) {
    if (transitioning) return;
    const next = applyAnswer(answers, id, value);
    setAnswers(next);
    setTransitioning(true);
    window.setTimeout(() => {
      setTransitioning(false);
      advanceTo(next);
    }, AUTO_ADVANCE_DELAY_MS);
  }

  function goBack() {
    if (stepIndex === 0) return;
    setStepIndex((i) => i - 1);
  }

  // Used by the text question's explicit Continue button only.
  function goNext() {
    advanceTo(answers);
  }

  return (
    <>
    <div className="assessment-shell">
      <div className="assessment-progress-head">
        <span>
          Step {stepIndex + 1} / {visibleQuestions.length}
        </span>
        <span>{progressPct}%</span>
      </div>
      <div className="assessment-progress-track">
        <div className="assessment-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="assessment-question" key={currentQuestion.id}>
        <h2>{currentQuestion.question}</h2>

        {currentQuestion.type === "cards" && (
          <div className={`option-grid ${transitioning ? "is-transitioning" : ""}`}>
            {currentQuestion.options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={answers[currentQuestion.id] === option.value}
                className={`option-card ${answers[currentQuestion.id] === option.value ? "is-selected" : ""}`}
                onClick={() => selectAndAdvance(currentQuestion.id, option.value)}
                disabled={transitioning}
              >
                {option.label}
                <span className="check">
                  <IconCheckCircle />
                </span>
              </button>
            ))}
          </div>
        )}

        {currentQuestion.type === "select" && (
          <div className="field" style={{ marginBottom: "2rem" }}>
            <select
              aria-label={currentQuestion.question}
              value={answers[currentQuestion.id]}
              disabled={transitioning}
              onChange={(e) => selectAndAdvance(currentQuestion.id, e.target.value)}
            >
              <option value="" disabled>
                Select an option
              </option>
              {currentQuestion.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {currentQuestion.type === "text" && (
          <div className="field" style={{ marginBottom: "2rem" }}>
            <input
              aria-label={currentQuestion.question}
              placeholder={currentQuestion.placeholder}
              value={answers[currentQuestion.id]}
              onChange={(e) => updateAnswer(currentQuestion.id, e.target.value)}
              aria-invalid={validationError(currentQuestion, answers) !== null}
            />
            {validationError(currentQuestion, answers) && (
              <p className="error-text" style={{ marginTop: "0.5rem" }}>
                {validationError(currentQuestion, answers)}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="assessment-nav-row">
        <button type="button" className="btn btn-outline" onClick={goBack} disabled={stepIndex === 0}>
          Back
        </button>
        {currentQuestion.type === "text" && (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={goNext}
            disabled={!isAnswered(currentQuestion, answers)}
          >
            {isLast ? "See my assessment" : "Continue"}
            <IconArrowRight className="btn-arrow" />
          </button>
        )}
      </div>
    </div>

    {phase === "saving" && (
      <div className="modal-overlay">
        <div className="modal-card">
          <div className="modal-badge">
            <IconCheckCircle />
          </div>
          <span className="eyebrow" style={{ justifyContent: "center" }}>
            Assessment complete
          </span>
          <h2 style={{ fontSize: "1.4rem", marginTop: "0.3rem" }}>Updating your results…</h2>
          <p className="muted">Taking you to your dashboard.</p>
        </div>
      </div>
    )}

    {phase === "results" && (
      <div className="modal-overlay">
        <div className="modal-card">
          <div className="modal-badge">
            <IconCheckCircle />
          </div>
          <span className="eyebrow" style={{ justifyContent: "center" }}>
            Assessment complete
          </span>
          <h2 style={{ fontSize: "1.4rem", marginTop: "0.3rem" }}>Your results are ready</h2>
          <p className="muted">
            Create a free account or log in to see which filings apply to
            your business, and when they&apos;re due.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <Link href="/signup?next=/onboarding" className="btn btn-primary btn-lg">
              Create Free Account
              <IconArrowRight className="btn-arrow" />
            </Link>
            <Link href="/login?next=/onboarding" className="btn btn-outline btn-lg">
              Log in
            </Link>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ marginTop: "0.75rem" }}
            onClick={() => setPhase("questions")}
          >
            ← Back
          </button>
        </div>
      </div>
    )}
    </>
  );
}
