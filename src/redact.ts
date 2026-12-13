const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const E164 = /\+\d{8,15}/g;
const LOCAL_PHONE = /\b(?:\d{3}[-.\s]){2}\d{4}\b/g;

export function redact(text: string): string {
  return text
    .replace(EMAIL, "[email]")
    .replace(E164, "[phone]")
    .replace(LOCAL_PHONE, "[phone]");
}
