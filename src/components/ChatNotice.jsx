import { t } from '../lib/i18n.js';

// Always visible where she writes to the other side. The wording is the lawyer's (28.12.2026).
export default function ChatNotice() {
  return <p className="chat-notice">{t("לידיעתך: הודעות בצ'אט עשויות להיבדק על ידי צוות LiDress לצורכי אבטחה, בירור מחלוקות ואכיפת תנאי השימוש.")}</p>;
}
