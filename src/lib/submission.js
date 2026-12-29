export function shouldSubmitOnEnter({ key, shiftKey = false, isComposing = false }) {
  return key === 'Enter' && !shiftKey && !isComposing;
}

export function restorePromptAfterFailure(currentDraft, submittedText) {
  const draft = typeof currentDraft === 'string' ? currentDraft : '';
  const submitted = typeof submittedText === 'string' ? submittedText.trim() : '';
  if (!submitted || !draft.trim() || draft.trim() === submitted) return submitted;
  return `${submitted}\n\n${draft}`;
}

export function clearSubmittedDraft(currentDraft, submittedDraft) {
  return currentDraft === submittedDraft ? '' : currentDraft;
}
