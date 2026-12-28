export interface PrivacyFinding {
  label: string;
  message: string;
}

const SENSITIVE_PATTERNS: { regex: RegExp; label: string; message: string }[] = [
  {
    regex: /\b(password|passcode|passwd)\s*[:=]/i,
    label: 'Possible password',
    message: 'Your rules keep passwords out of Second Brain notes.',
  },
  {
    regex: /\b(pin|cvv|otp)\s*[:=]\s*\d{3,}/i,
    label: 'Possible PIN or code',
    message: 'Your rules keep PINs and security codes out of notes.',
  },
  {
    regex: /\b(ssn|passport|aadhaar|pan|driver['’]?s?\s*license)\s*[:=#]?\s*[A-Z0-9-]{4,}/i,
    label: 'Possible ID number',
    message: 'Your rules keep ID numbers out of notes.',
  },
  {
    regex: /\b(sk-[a-zA-Z0-9]{16,}|AIza[a-zA-Z0-9_-]{20,}|ghp_[a-zA-Z0-9]{20,})/,
    label: 'Possible API key',
    message: 'Avoid storing credentials or tokens in notes.',
  },
  {
    regex: /\b(confidential client|internal employer|nda)\b/i,
    label: 'Possible employer or client data',
    message: 'Double-check your rule against storing employer or client data.',
  },
];

export function checkSensitiveContent(text: string): PrivacyFinding[] {
  if (!text.trim()) return [];
  const findings: PrivacyFinding[] = [];
  for (const pattern of SENSITIVE_PATTERNS) {
    if (pattern.regex.test(text)) {
      findings.push({ label: pattern.label, message: pattern.message });
    }
  }
  return findings;
}
