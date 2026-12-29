import { Router } from "express";
import { callGeminiWithRetry, isGeminiConfigured } from "../services/gemini";

export const defineRouter = Router();

// Defines a Norwegian word in context using Gemini.
// Body: { word: string, context: string }
// Returns: { definitionNo: string, definitionEn: string }
defineRouter.post("/define", async (req, res) => {
  const { word, context } = req.body ?? {};
  if (typeof word !== "string" || !word.trim()) {
    return res.status(400).json({ error: "word required" });
  }
  if (!isGeminiConfigured()) {
    return res.status(500).json({ error: "GEMINI_API_KEY not configured" });
  }

  const isPhrase = /\s/.test(word.trim());
  const prompt = [
    isPhrase ? `Norwegian phrase: "${word}"` : `Norwegian word: "${word}"`,
    context ? `Sentence/paragraph it appears in: "${context}"` : `(no context provided)`,
    ``,
    `Return JSON with two fields:`,
    isPhrase
      ? `- "definitionNo": a concise Norwegian paraphrase or explanation of this phrase as used in this context. Max 12 words. No example sentence.`
      : `- "definitionNo": a concise Norwegian definition of the word as used in this context. Max 10 words. No example sentence. No filler.`,
    isPhrase
      ? `- "definitionEn": the natural English translation of the phrase. As short and idiomatic as possible. Multi-word is fine.`
      : `- "definitionEn": the single best one-word English translation. One word only.`,
  ].join("\n");

  try {
    const result = await callGeminiWithRetry({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            definitionNo: { type: "STRING" },
            definitionEn: { type: "STRING" },
          },
          required: ["definitionNo", "definitionEn"],
        },
        temperature: 0.2,
      },
    });

    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const parsed = JSON.parse(result.text);
    const definitionNo = String(parsed.definitionNo ?? "").trim();
    const rawEn = String(parsed.definitionEn ?? "").trim();
    const definitionEn = isPhrase ? rawEn : (rawEn.split(/\s+/)[0] ?? "");

    return res.json({ definitionNo, definitionEn });
  } catch (e) {
    console.error("Define route error:", e);
    return res.status(500).json({ error: "lookup failed" });
  }
});

const PARTS_OF_SPEECH = ["noun", "verb", "adjective", "other"];
const FORM_FIELDS = [
  "gender",
  "indefiniteSingular",
  "definiteSingular",
  "indefinitePlural",
  "definitePlural",
  "infinitive",
  "present",
  "preterite",
  "presentPerfect",
  "masculine",
  "feminine",
  "neuter",
  "plural",
  "definite",
];

// Lists the inflected forms of a Norwegian word using Gemini.
// Body: { word: string, definition?: string }
// Returns: { partOfSpeech: "noun" | "verb" | "adjective" | "other", forms: Record<string, string> }
// Forms that don't apply to the word are left out.
defineRouter.post("/forms", async (req, res) => {
  const { word, definition } = req.body ?? {};
  if (typeof word !== "string" || !word.trim()) {
    return res.status(400).json({ error: "word required" });
  }
  if (!isGeminiConfigured()) {
    return res.status(500).json({ error: "GEMINI_API_KEY not configured" });
  }

  const prompt = [
    `Norwegian (Bokmål) word: "${word.trim()}"`,
    typeof definition === "string" && definition.trim()
      ? `Meaning it is used with: "${definition.trim()}"`
      : `(no meaning provided)`,
    ``,
    `The word may already be inflected. Find its dictionary form, then return JSON with its standard Bokmål forms.`,
    `- "partOfSpeech": "noun", "verb", "adjective" or "other". Use "other" for multi-word phrases and all other word classes.`,
    `Fill in only the fields for that part of speech, and use an empty string for every other field and for any form that does not exist (e.g. the plural of an uncountable noun).`,
    `- Noun: "gender" is "en", "ei" or "et"; use "en/ei" if both are accepted. "indefiniteSingular" with article (en bil), "definiteSingular" (bilen), "indefinitePlural" (biler), "definitePlural" (bilene).`,
    `- Verb: "infinitive" with å (å spise), "present" (spiser), "preterite" (spiste), "presentPerfect" with har (har spist).`,
    `- Adjective, as it appears before a noun, without the noun or article: "masculine" (stor), "feminine" (stor), "neuter" (stort), "plural" (store), "definite" (store).`,
    `Give only the forms themselves, with no explanations. Separate accepted variants with " / ".`,
  ].join("\n");

  try {
    const result = await callGeminiWithRetry({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            partOfSpeech: { type: "STRING", enum: PARTS_OF_SPEECH },
            ...Object.fromEntries(FORM_FIELDS.map((f) => [f, { type: "STRING" }])),
          },
          required: ["partOfSpeech", ...FORM_FIELDS],
        },
        temperature: 0,
      },
    });

    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const parsed = JSON.parse(result.text);
    const partOfSpeech = PARTS_OF_SPEECH.includes(parsed.partOfSpeech)
      ? parsed.partOfSpeech
      : "other";
    const forms: Record<string, string> = {};
    for (const field of FORM_FIELDS) {
      const value = String(parsed[field] ?? "").trim();
      if (value) forms[field] = value;
    }
    return res.json({ partOfSpeech, forms });
  } catch (e) {
    console.error("Forms route error:", e);
    return res.status(500).json({ error: "forms lookup failed" });
  }
});

// Generates a very short topic descriptor for a chunk of text using Gemini.
// Body: { text: string }
// Returns: { theme: string }
defineRouter.post("/theme", async (req, res) => {
  const { text } = req.body ?? {};
  if (typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ error: "text required" });
  }
  if (!isGeminiConfigured()) {
    return res.status(500).json({ error: "GEMINI_API_KEY not configured" });
  }

  const prompt = [
    `Read the following text and produce a very short topic descriptor (2-5 words) summarizing what it is about.`,
    `The theme MUST be written in Norwegian (Bokmål), regardless of the language of the source text.`,
    `Return JSON with one field "theme". No punctuation at the end. Title Case.`,
    ``,
    `Text:`,
    `"""`,
    text,
    `"""`,
  ].join("\n");

  try {
    const result = await callGeminiWithRetry({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: { theme: { type: "STRING" } },
          required: ["theme"],
        },
        temperature: 0.3,
      },
    });

    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const parsed = JSON.parse(result.text);
    const theme = String(parsed.theme ?? "").trim();
    return res.json({ theme });
  } catch (e) {
    console.error("Theme route error:", e);
    return res.status(500).json({ error: "theme lookup failed" });
  }
});
