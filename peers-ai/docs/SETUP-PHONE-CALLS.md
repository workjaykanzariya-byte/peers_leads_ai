# Peers AI: what you need for real phone calls

Web calls and chat in the browser already work with no keys (your own AI on this PC through Ollama).
Real phone calls need three things: a phone number, speech services, and a public address for the voice service.

## 1. Phone number (pick one)
| Provider | Why | What to paste in Peers AI > Phone numbers |
|---|---|---|
| **Exotel** | Indian numbers, KYC done in India, good for +91 calling | API key, API token, account SID, virtual number |
| **Plivo** | Cheap per minute, Indian and international numbers | Auth ID, auth token, number |
| **Twilio** | Easiest to start (free trial credit), works today with the voice service | Account SID, auth token, number |
| Your own SIP trunk | If your company already has one | SIP address, username, password |

Today the voice service speaks Twilio's audio stream format with Deepgram for speech. Exotel and Plivo streams need a small adapter, which I add once you pick one.
Calling Indian mobiles needs a provider registered for India (DLT and KYC rules); Exotel or Plivo India are the usual choice for that.

## 2. Speech (one key covers both)
- **Deepgram** (recommended): speech-to-text (Nova-3) and voice (Aura). New accounts get free credit. Paste the key in Settings > Calling for both "Speech-to-text" and "Voice".
- Alternatives: Sarvam AI (Indian languages, Hindi and Gujarati), ElevenLabs or Cartesia (most natural voices, paid).

## 3. AI model (optional)
Your PC's Ollama is free but slower (about 7 to 9 seconds per answer on this machine). For phone calls a fast model is better:
- **Groq** (free tier, very fast) or **Google Gemini** (free tier). Add in Settings > AI models > Add a provider.

## 4. Public address for the voice service
The phone provider must reach `peers-ai/voice` (port 8812) over https. Either:
- deploy it on your server with a domain (for example `voice.yourdomain.com`), or
- for testing, run a tunnel (Cloudflare Tunnel or ngrok) to `http://127.0.0.1:8812`.
Put that https address in Settings > Calling > Voice service address.

## Start everything
- Peers Leads: `start.bat` as before.
- Peers AI: `peers-ai\start-peers-ai.bat` (API 8811, app 5181, scheduler for the dialer).
- Voice service (only once you have the keys above): `cd peers-ai\voice` then `npm start`.
