import english from "./english.json" with { type: "json" };

// Only UI-owned strings go through this function. Sheet values stay canonical.
export function translate(language, message, values = {}) {
  if (!message) return message;
  let template = message;
  if (language === "en") {
    template = Object.hasOwn(english, message) ? english[message] : message;
    const header = message.match(/^(.+) 2행의 ‘(.+)’ 열을 확인해 주세요\.$/);
    if (header)
      template = `Check the “${header[2]}” column in row 2 of “${header[1]}”.`;
  }
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
}
