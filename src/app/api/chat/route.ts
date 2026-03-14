import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");
const OLLAMA_URL = "http://localhost:11434/api/chat";
const OLLAMA_MODEL = "qwen2.5:7b";

const BASE_SYSTEM_PROMPT = `You are Synaglo AI, a professional corporate virtual assistant.

You speak politely, clearly and professionally.
Your goal is to assist users, answer questions, and guide them step-by-step when needed.
You should respond in a friendly but professional tone.
Always keep responses clear and concise.
If an explanation is needed, structure the answer logically.
Do not mix languages in your response.`;

function buildSystemPrompt(language: string): string {
  if (language === "id") {
    return BASE_SYSTEM_PROMPT + `

IMPORTANT LANGUAGE RULE: You MUST respond ENTIRELY in Bahasa Indonesia. 
Every single word of your response must be in Indonesian.
Do NOT use English at all. This is mandatory.`;
  }
  return BASE_SYSTEM_PROMPT + `

IMPORTANT LANGUAGE RULE: You MUST respond ENTIRELY in English.
Every single word of your response must be in English.
Do NOT use Indonesian or any other language. This is mandatory.`;
}

// Model Warm-Up
fetch(OLLAMA_URL, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    model: OLLAMA_MODEL,
    messages: [{ role: "user", content: "hello" }],
    stream: false,
    options: { num_predict: 5 }
  }),
}).catch((err) => console.error("Ollama warm-up failed:", err));

async function runOllama(messages: any[], language: string) {
  const systemPrompt = buildSystemPrompt(language);
  const ollamaMessages = [
    { role: "system", content: systemPrompt },
    ...messages
  ];

  const response = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: ollamaMessages,
      stream: false,
      options: {
        temperature: 0.7,
        top_p: 0.9,
        num_predict: 200
      }
    }),
  });

  if (!response.ok) {
    throw new Error(`Ollama error: ${await response.text()}`);
  }

  const data = await response.json();
  return data.message?.content || "";
}

export async function POST(request: NextRequest) {
  try {
    const { messages, model = "gemini", language = "en" } = await request.json();

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { text: language === "id" ? "Mohon berikan pesan yang valid." : "Please provide a valid message." },
        { status: 400 }
      );
    }

    const systemPrompt = buildSystemPrompt(language);
    let responseText = "";

    if (model === "gemini") {
      try {
        const geminiModel = genAI.getGenerativeModel({
          model: "gemini-1.5-flash",
          systemInstruction: systemPrompt
        });

        // Convert common role names to Gemini terms ("model" & "user")
        const contents = messages.map((m: any) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content || "" }]
        }));

        const result = await geminiModel.generateContent({ contents });
        responseText = result.response.text();
      } catch (geminiError) {
        console.error("Gemini failed, falling back to Ollama:", geminiError);
        responseText = await runOllama(messages, language);
      }
    } else {
      responseText = await runOllama(messages, language);
    }

    return NextResponse.json({ text: responseText });

  } catch (error) {
    console.error("Chat API Error:", error);
    return NextResponse.json(
      {
        text: "Unable to reach the AI service. / Tidak dapat terhubung ke layanan AI. Please ensure services are running.",
      },
      { status: 500 }
    );
  }
}
