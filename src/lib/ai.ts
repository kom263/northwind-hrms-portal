import fs from "fs";
import path from "path";

export type AiProvider = "openai" | "gemini" | "anthropic";

export interface AiStatus {
  enabled: boolean;
  provider: AiProvider | null;
  model: string | null;
}

export interface PolicySection {
  id: string;
  title: string;
  content: string;
}

export interface PolicyAnswerResult {
  answer: string;
  citations: Array<{ sectionId: string; title: string; excerpt: string }>;
  usedLLM: true;
  provider: AiProvider;
  model: string;
}

export interface ResumeScreeningMatch {
  requirement: string;
  supported: boolean;
  quote: string | null;
  quoteVerifiedInResume: boolean;
  explanation: string;
}

export interface ScreenedResumeResult {
  fileName: string;
  candidateName: string;
  matchedCount: number;
  totalRequirements: number;
  matches: ResumeScreeningMatch[];
}

export interface ResumeScreeningResponse {
  jobTitle: string;
  requirements: string[];
  candidates: ScreenedResumeResult[];
  usedLLM: true;
  provider: AiProvider;
  model: string;
}

export function getAiStatus(): AiStatus {
  if (process.env.OPENAI_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    };
  }
  if (process.env.GEMINI_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "gemini",
      model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    };
  }
  if (process.env.ANTHROPIC_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "anthropic",
      model: process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-haiku-latest",
    };
  }
  return { enabled: false, provider: null, model: null };
}

async function callLLM(
  systemPrompt: string,
  userPrompt: string,
  jsonMode = true
): Promise<{ text: string; provider: AiProvider; model: string }> {
  const status = getAiStatus();
  if (!status.enabled || !status.provider || !status.model) {
    throw new Error(
      "AI features are disabled: no OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY is configured."
    );
  }

  if (status.provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
      },
      body: JSON.stringify({
        model: status.model,
        temperature: 0,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${detail}`);
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new Error("Empty response from OpenAI API.");
    }
    return { text: content, provider: status.provider, model: status.model };
  }

  if (status.provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY!.trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      status.model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0,
          ...(jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${detail}`);
    }
    const data = await res.json();
    const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof content !== "string") {
      throw new Error("Empty response from Gemini API.");
    }
    return { text: content, provider: status.provider, model: status.model };
  }

  // Anthropic
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!.trim(),
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: status.model,
      max_tokens: 2048,
      temperature: 0,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Anthropic API error (${res.status}): ${detail}`);
  }
  const data = await res.json();
  const content = data?.content?.[0]?.text;
  if (typeof content !== "string") {
    throw new Error("Empty response from Anthropic API.");
  }
  return { text: content, provider: status.provider, model: status.model };
}

function parseJsonResponse<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  return JSON.parse(cleaned) as T;
}

/**
 * Plain deterministic rule: extracts raw text from `data/policy.pdf` using pdf-parse
 * and splits it into named sections based on "Section N:" headings.
 */
export async function loadPolicySections(): Promise<PolicySection[]> {
  const pdfPath = path.join(process.cwd(), "data", "policy.pdf");
  if (!fs.existsSync(pdfPath)) {
    throw new Error("Policy PDF not found at data/policy.pdf");
  }

  const buffer = fs.readFileSync(pdfPath);
  // Import internal parser directly to avoid pdf-parse v1.1.1 index.js debug-mode file read
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
    buf: Buffer
  ) => Promise<{ text: string }>;
  const parsed = await pdfParse(buffer);
  const rawText = parsed.text || "";

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  const sections: PolicySection[] = [];
  let current: PolicySection | null = null;
  const headingRegex = /^(Section\s+\d+\s*[:.-]\s*.+)$/i;

  for (const line of lines) {
    const match = line.trim().match(headingRegex);
    if (match) {
      if (current) sections.push(current);
      const title = match[1].trim();
      const idMatch = title.match(/Section\s+(\d+)/i);
      current = {
        id: idMatch ? `Section ${idMatch[1]}` : `Section ${sections.length + 1}`,
        title,
        content: title,
      };
    } else if (current) {
      current.content += `\n${line}`;
    }
  }
  if (current) sections.push(current);

  if (sections.length === 0 && rawText.trim().length > 0) {
    sections.push({
      id: "Section 1",
      title: "Company Policy Document",
      content: rawText.trim(),
    });
  }

  return sections;
}

/**
 * Answers an employee question strictly from the attached policy PDF.
 */
export async function askPolicyAssistant(
  question: string
): Promise<PolicyAnswerResult> {
  const sections = await loadPolicySections();
  const contextBlock = sections
    .map((s) => `[${s.id}] ${s.title}\n${s.content}`)
    .join("\n\n---\n\n");

  const systemPrompt = [
    "You are Northwind Labs' HR Policy Assistant.",
    "Answer the employee's question using ONLY the provided Policy Document sections.",
    "Rules:",
    '1. If the answer is NOT explicitly stated in the provided policy text, you MUST respond with answer: "I don\'t know" and an empty citedSections array []. Do NOT guess, extrapolate, or use outside knowledge.',
    "2. If the answer IS in the policy text, give a clear concise answer and list every section ID (e.g. \"Section 2\") you relied on in citedSections.",
    '3. Return strictly valid JSON matching: {"answer": string, "citedSections": string[]}.',
  ].join("\n");

  const userPrompt = `Policy Document:\n${contextBlock}\n\nEmployee Question: ${question}`;
  const llmRes = await callLLM(systemPrompt, userPrompt, true);
  const parsed = parseJsonResponse<{
    answer?: string;
    citedSections?: string[];
  }>(llmRes.text);

  const answerText = (parsed.answer ?? "").trim() || "I don't know";
  const isUnknown = /^i don['’]t know\.?$/i.test(answerText);

  const citations = isUnknown
    ? []
    : (parsed.citedSections ?? [])
        .map((ref) => {
          const found = sections.find(
            (s) =>
              s.id.toLowerCase() === ref.trim().toLowerCase() ||
              s.title.toLowerCase().includes(ref.trim().toLowerCase())
          );
          if (!found) return null;
          return {
            sectionId: found.id,
            title: found.title,
            excerpt: found.content.slice(0, 320),
          };
        })
        .filter(
          (c): c is { sectionId: string; title: string; excerpt: string } =>
            c !== null
        );

  return {
    answer: isUnknown ? "I don't know" : answerText,
    citations,
    usedLLM: true,
    provider: llmRes.provider,
    model: llmRes.model,
  };
}

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Plain deterministic rule: parses JD requirements and reads the 5 resumes from `data/`.
 */
export function loadJobDescriptionAndResumes(): {
  jobTitle: string;
  requirements: string[];
  resumes: Array<{ fileName: string; candidateName: string; text: string }>;
} {
  const dataDir = path.join(process.cwd(), "data");
  const jdPath = path.join(dataDir, "job_description.txt");
  const resumesDir = path.join(dataDir, "resumes");

  if (!fs.existsSync(jdPath)) {
    throw new Error("Job description not found at data/job_description.txt");
  }
  if (!fs.existsSync(resumesDir)) {
    throw new Error("Resumes directory not found at data/resumes");
  }

  const jdText = fs.readFileSync(jdPath, "utf-8");
  const lines = jdText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const titleLine = lines.find((l) => /^role:/i.test(l));
  const jobTitle = titleLine
    ? titleLine.replace(/^role:\s*/i, "").trim()
    : "Open Position";

  const requirements = lines
    .filter((l) => /^\d+[.)]\s+/.test(l) || /^[-*]\s+/.test(l))
    .map((l) => l.replace(/^(?:\d+[.)]|[-*])\s+/, "").trim());

  const files = fs
    .readdirSync(resumesDir)
    .filter((f) => f.endsWith(".txt") || f.endsWith(".md"))
    .sort();

  const resumes = files.map((fileName) => {
    const text = fs.readFileSync(path.join(resumesDir, fileName), "utf-8");
    const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? fileName;
    const candidateName = firstLine.split("—")[0].split("|")[0].trim();
    return { fileName, candidateName, text };
  });

  return { jobTitle, requirements, resumes };
}

/**
 * Screens each resume against each JD requirement using an LLM, then
 * runs a plain-rule verbatim substring verification on every quoted line.
 */
export async function screenResumes(): Promise<ResumeScreeningResponse> {
  const { jobTitle, requirements, resumes } = loadJobDescriptionAndResumes();
  const status = getAiStatus();
  if (!status.enabled || !status.provider || !status.model) {
    throw new Error(
      "AI features are disabled: no OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY is configured."
    );
  }

  const systemPrompt = [
    "You are an objective technical recruiter evaluating a candidate resume against numbered job requirements.",
    "For EACH requirement, determine whether the resume explicitly supports it.",
    "Rules:",
    "1. Set supported: true ONLY if the resume provides clear evidence for the requirement.",
    "2. If supported is true, you MUST copy an EXACT verbatim substring/line from the resume as `quote` (do not paraphrase or alter punctuation).",
    "3. If supported is false, set `quote` to null.",
    '4. Return strictly valid JSON: {"matches": [{"requirementIndex": number, "supported": boolean, "quote": string | null, "explanation": string}]}.',
  ].join("\n");

  const reqBlock = requirements
    .map((r, idx) => `${idx + 1}. ${r}`)
    .join("\n");

  const candidates: ScreenedResumeResult[] = await Promise.all(
    resumes.map(async (resume) => {
      const userPrompt = `Job Requirements:\n${reqBlock}\n\nCandidate Resume (${resume.candidateName}):\n${resume.text}`;
      const llmRes = await callLLM(systemPrompt, userPrompt, true);
      const parsed = parseJsonResponse<{
        matches?: Array<{
          requirementIndex: number;
          supported: boolean;
          quote: string | null;
          explanation?: string;
        }>;
      }>(llmRes.text);

      const normalizedResume = normalizeWhitespace(resume.text);

      const matches: ResumeScreeningMatch[] = requirements.map((req, idx) => {
        const found = parsed.matches?.find(
          (m) => m.requirementIndex === idx + 1
        );
        const rawQuote = found?.quote ? found.quote.trim() : null;
        const quoteVerifiedInResume =
          Boolean(rawQuote) &&
          normalizedResume.includes(normalizeWhitespace(rawQuote!));

        const supported = Boolean(found?.supported);
        return {
          requirement: req,
          supported,
          quote: rawQuote,
          quoteVerifiedInResume,
          explanation: found?.explanation?.trim() || "",
        };
      });

      return {
        fileName: resume.fileName,
        candidateName: resume.candidateName,
        matchedCount: matches.filter((m) => m.supported).length,
        totalRequirements: requirements.length,
        matches,
      };
    })
  );

  return {
    jobTitle,
    requirements,
    candidates,
    usedLLM: true,
    provider: status.provider,
    model: status.model,
  };
}
