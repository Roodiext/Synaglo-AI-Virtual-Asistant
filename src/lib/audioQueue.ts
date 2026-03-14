/**
 * Audio Queue System to handle sequential playback of generated voice lines.
 * Exposes the currently-playing HTMLAudioElement for Web Audio API analysis.
 */

type SpeakingChangeCallback = (isSpeaking: boolean) => void;
type AudioStartCallback = (audio: HTMLAudioElement) => void;

class AudioQueueManager {
  private queue: string[] = [];
  private isPlaying = false;
  private onSpeakingChange: SpeakingChangeCallback | null = null;
  private onAudioStartCallback: AudioStartCallback | null = null;
  private currentAudio: HTMLAudioElement | null = null;

  /**
   * Set callback to update the UI/Avatar state
   */
  setCallback(callback: SpeakingChangeCallback) {
    this.onSpeakingChange = callback;
  }

  /**
   * Set callback fired when a new audio element starts playing.
   * Used by the audio analyser to connect Web Audio API nodes.
   */
  setAudioStartCallback(callback: AudioStartCallback) {
    this.onAudioStartCallback = callback;
  }

  /**
   * Returns the currently playing HTMLAudioElement, or null.
   */
  getCurrentAudio(): HTMLAudioElement | null {
    return this.currentAudio;
  }

  /**
   * Adds an audio object URL to the play queue
   */
  enqueueAudio(audioUrl: string) {
    this.queue.push(audioUrl);
    this.playNext();
  }

  /**
   * Plays the next item if nothing is currently playing
   */
  private playNext() {
    if (this.isPlaying || this.queue.length === 0) return;

    this.isPlaying = true;
    this.onSpeakingChange?.(true);

    const nextUrl = this.queue.shift()!;
    this.currentAudio = new Audio(nextUrl);

    this.currentAudio.onended = () => {
      URL.revokeObjectURL(nextUrl);
      this.isPlaying = false;
      this.currentAudio = null;
      if (this.queue.length === 0) {
        this.onSpeakingChange?.(false);
      } else {
        this.playNext();
      }
    };

    this.currentAudio.onerror = (e) => {
      console.error("Audio playback error:", e);
      URL.revokeObjectURL(nextUrl);
      this.isPlaying = false;
      this.currentAudio = null;
      if (this.queue.length === 0) {
        this.onSpeakingChange?.(false);
      } else {
        this.playNext();
      }
    };

    // Notify analyser synchronously BEFORE play() so the source node
    // is fully connected when audio playback begins.
    if (this.currentAudio) {
      this.currentAudio.crossOrigin = "anonymous";
      this.onAudioStartCallback?.(this.currentAudio);
    }

    this.currentAudio.play().catch((err) => {
      console.error("Failed to play audio:", err);
      this.isPlaying = false;
      this.currentAudio = null;
      if (this.queue.length === 0) {
        this.onSpeakingChange?.(false);
      } else {
        this.playNext();
      }
    });
  }

  /**
   * Clears queue and stops currently playing audio
   */
  clear() {
    this.queue.forEach(url => URL.revokeObjectURL(url));
    this.queue = [];
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }
    this.isPlaying = false;
    this.onSpeakingChange?.(false);
  }
}

export const audioQueue = new AudioQueueManager();
