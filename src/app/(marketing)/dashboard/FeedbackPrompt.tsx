"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";
import { FEEDBACK_FORM_EMBED_URL } from "@/lib/links";
import { IconArrowRight, IconMessageQuestion, IconStar, IconCheckCircle } from "@/components/icons";

// Feedback prompt for the test run. Pops up shortly after someone arrives
// in the app, then again every few minutes while they're using it, until
// they've actually submitted the form. Submission is detected when the
// embedded Google Form loads its "response recorded" page (the frame
// loads a second time).
const DONE_KEY = "rulla_feedback_submitted_v2";
const LAST_SHOWN_KEY = "rulla_feedback_last_shown";
export const FEEDBACK_OPEN_EVENT = "rulla:open-feedback";
const FIRST_DELAY_MS = 2500;
const REPEAT_MS = 3 * 60 * 1000;

function hasSubmitted(): boolean {
  try {
    return window.localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return false;
  }
}

function markSubmitted() {
  try {
    window.localStorage.setItem(DONE_KEY, "1");
  } catch {
    // Storage blocked: the prompt may show again, which is harmless.
  }
}

function lastShown(): number | null {
  try {
    const raw = window.sessionStorage.getItem(LAST_SHOWN_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

function rememberShown() {
  try {
    window.sessionStorage.setItem(LAST_SHOWN_KEY, String(Date.now()));
  } catch {
    // Ignore.
  }
}

/** Opens the in-app feedback form from anywhere in the app. */
export function FeedbackButton({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(FEEDBACK_OPEN_EVENT))}>
      {children}
    </button>
  );
}

export default function FeedbackPrompt() {
  const [step, setStep] = useState<"closed" | "ask" | "form" | "thanks">("closed");
  const frameLoads = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  // Schedules the next automatic prompt: soon after arriving (first time
  // this visit), otherwise 3 minutes after it was last shown.
  function schedule() {
    window.clearTimeout(timer.current);
    if (hasSubmitted()) return;
    const last = lastShown();
    const delay = last === null ? FIRST_DELAY_MS : Math.max(FIRST_DELAY_MS, last + REPEAT_MS - Date.now());
    timer.current = window.setTimeout(() => {
      setStep((s) => {
        if (s !== "closed") return s;
        rememberShown();
        return "ask";
      });
    }, delay);
  }

  useEffect(() => {
    function openForm() {
      frameLoads.current = 0;
      rememberShown();
      setStep("form");
    }
    window.addEventListener(FEEDBACK_OPEN_EVENT, openForm);
    schedule();
    return () => {
      window.removeEventListener(FEEDBACK_OPEN_EVENT, openForm);
      window.clearTimeout(timer.current);
    };
  }, []);

  function close() {
    setStep("closed");
    schedule();
  }

  function onFrameLoad() {
    frameLoads.current += 1;
    // First load is the form itself; a later load is Google's
    // "your response has been recorded" page.
    if (frameLoads.current >= 2) {
      markSubmitted();
      window.clearTimeout(timer.current);
      window.setTimeout(() => setStep("thanks"), 1500);
    }
  }

  if (step === "closed") return null;

  if (step === "thanks") {
    return (
      <Modal onClose={() => setStep("closed")}>
        <div className="feedback-prompt">
          <span className="feedback-prompt-icon is-done">
            <IconCheckCircle />
          </span>
          <h3>Thank you!</h3>
          <p>Your feedback helps us make Rulla better for every business.</p>
          <div className="feedback-prompt-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setStep("closed")}>
              Back to my dashboard
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  if (step === "form") {
    return (
      <Modal onClose={close}>
        <div className="feedback-form-head">
          <IconStar />
          <h3>Share your feedback</h3>
        </div>
        <iframe className="feedback-form-frame" src={FEEDBACK_FORM_EMBED_URL} title="Rulla feedback form" onLoad={onFrameLoad}>
          Loading…
        </iframe>
      </Modal>
    );
  }

  return (
    <Modal onClose={close}>
      <div className="feedback-prompt">
        <span className="feedback-prompt-icon">
          <IconMessageQuestion />
        </span>
        <h3>Help us improve Rulla for you</h3>
        <p>
          Tell us what you think in a short form. It takes about two minutes and shapes what we build next.
        </p>
        <div className="feedback-prompt-actions">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => {
              frameLoads.current = 0;
              setStep("form");
            }}
          >
            Give feedback
            <IconArrowRight className="btn-arrow" />
          </button>
          <button type="button" className="btn btn-ghost" onClick={close}>
            Maybe later
          </button>
        </div>
      </div>
    </Modal>
  );
}
