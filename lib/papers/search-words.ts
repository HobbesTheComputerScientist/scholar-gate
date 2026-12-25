const FILLER = new Set(
  "a an and are at be by can could do does for from has have how i in into is it its my of on or some that the their them they this to us was we what when where which who why will with would your".split(" "),
);

/** "How phone use at night affects teens' sleep" → "phone use night affects teens sleep" */
export function toSearchWords(topic: string): string {
  const words = topic
    .replace(/[’']/g, "")
    .split(/[^\p{L}\p{N}-]+/u)
    .filter((word) => word && !FILLER.has(word.toLowerCase()));
  return words.slice(0, 7).join(" ") || topic.trim();
}
