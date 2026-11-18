import { useCallback, useEffect, useRef, useState } from 'react';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

/** Speech-to-text using the browser's SpeechRecognition (Chrome, Edge, Safari). */
export function useSpeechRecognition({ onText, onError }) {
  const [listening, setListening] = useState(false);
  const ref = useRef(null);

  const stop = useCallback(() => ref.current?.stop(), []);

  const start = useCallback(() => {
    if (!Recognition) return;
    const rec = new Recognition();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (event) => {
      const text = Array.from(event.results).map((r) => r[0].transcript).join(' ').trim();
      if (text) onText(text);
    };
    rec.onerror = (event) => {
      const messages = {
        'not-allowed': 'Microphone access was blocked. Allow it in your browser settings.',
        'service-not-allowed': 'Microphone access was blocked. Allow it in your browser settings.',
        'no-speech': 'No speech was detected. Try again.',
        'audio-capture': 'No microphone was found.',
        network: 'Speech recognition needs an internet connection in this browser.',
      };
      onError?.(messages[event.error] || 'Speech recognition failed.');
    };
    rec.onend = () => setListening(false);
    ref.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }, [onText, onError]);

  useEffect(() => () => ref.current?.abort(), []);

  return { supported: Boolean(Recognition), listening, start, stop };
}

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

/** Plain text for speaking: removes markdown symbols and [n] citation markers. */
export function toSpeakable(markdown) {
  return String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[(\d+)\]/g, '')
    .replace(/[*_`#>]+/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Text-to-speech with play / stop / replay. Only one message speaks at a time. */
export function useSpeechSynthesis(text) {
  const [speaking, setSpeaking] = useState(false);
  const utterRef = useRef(null);

  const stop = useCallback(() => {
    if (!synth) return;
    synth.cancel();
    setSpeaking(false);
  }, []);

  const play = useCallback(() => {
    if (!synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(toSpeakable(text));
    u.lang = navigator.language || 'en-US';
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    utterRef.current = u;
    setSpeaking(true);
    synth.speak(u);
  }, [text]);

  useEffect(() => () => {
    if (utterRef.current && synth?.speaking) synth.cancel();
  }, []);

  return { supported: Boolean(synth), speaking, play, stop, replay: play };
}
