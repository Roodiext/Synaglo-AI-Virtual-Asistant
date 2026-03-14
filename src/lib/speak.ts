import { audioQueue } from "./audioQueue";


export async function speak(
    sentence: string,
    onSpeakingChange?: (isSpeaking: boolean) => void
): Promise<void> {
    if (onSpeakingChange) {
        audioQueue.setCallback(onSpeakingChange);
    }
    
    // Don't send empty strings to API
    if (!sentence || !sentence.trim()) return;

    try {
        const res = await fetch("/api/voice", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: sentence }),
        });

        if (!res.ok) {
            console.error("Voice API returned", res.status);
            return;
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        audioQueue.enqueueAudio(url);
    } catch (error) {
        console.error("speak() error:", error);
    }
}
