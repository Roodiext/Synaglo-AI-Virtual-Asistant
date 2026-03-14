import { NextRequest, NextResponse } from "next/server";

// ElevenLabs voice — Aria (female, multilingual, natural in both EN & ID)
const ELEVENLABS_VOICE_ID = "9BWtsMINqrJLrRacOk9x";
const ELEVENLABS_URL = `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`;

export async function POST(request: NextRequest) {
    try {
        const { text } = await request.json();

        if (!text || typeof text !== "string" || !text.trim()) {
            return NextResponse.json(
                { error: "Please provide a valid text string." },
                { status: 400 }
            );
        }

        const apiKey = process.env.ELEVENLABS_API_KEY;
        if (!apiKey) {
            console.error("ELEVENLABS_API_KEY is not set in environment variables.");
            return NextResponse.json(
                { error: "TTS service is not configured." },
                { status: 500 }
            );
        }

        // Retry logic — ElevenLabs can sometimes return 502 on transient failures
        let lastError = "";
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const response = await fetch(ELEVENLABS_URL, {
                    method: "POST",
                    headers: {
                        "xi-api-key": apiKey,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        text: text.trim(),
                        model_id: "eleven_multilingual_v2",
                        voice_settings: {
                            stability: 0.35,
                            similarity_boost: 0.85,
                            style: 0.7,
                            use_speaker_boost: true
                        },
                    }),
                });

                if (response.ok) {
                    const audioBuffer = await response.arrayBuffer();
                    return new Response(audioBuffer, {
                        headers: {
                            "Content-Type": "audio/mpeg",
                            "Content-Length": audioBuffer.byteLength.toString(),
                        },
                    });
                }

                // Log the actual error details from ElevenLabs
                const errorText = await response.text();
                lastError = `Status ${response.status}: ${errorText}`;
                console.error(`ElevenLabs API error (attempt ${attempt + 1}):`, response.status, errorText);

                // Only retry on 502/503 (transient server errors)
                if (response.status !== 502 && response.status !== 503) {
                    break;
                }

                // Brief pause before retry
                if (attempt < 1) {
                    await new Promise(resolve => setTimeout(resolve, 500));
                }
            } catch (fetchErr) {
                lastError = String(fetchErr);
                console.error(`ElevenLabs fetch error (attempt ${attempt + 1}):`, fetchErr);
            }
        }

        console.error("ElevenLabs all attempts failed. Last error:", lastError);
        return NextResponse.json(
            { error: `Failed to generate speech: ${lastError}` },
            { status: 502 }
        );
    } catch (error) {
        console.error("Voice API Error:", error);
        return NextResponse.json(
            { error: "Internal server error during speech generation." },
            { status: 500 }
        );
    }
}