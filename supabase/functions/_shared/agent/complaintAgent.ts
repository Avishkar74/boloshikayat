import { z } from "zod";
import { type AgentTurn, type ConverseRequest, type Language, LlmTurn, type StructuredComplaint } from "../../../../shared/src/index.ts";
import type { JsonChatModel, Transcriber } from "../ai/ports.ts";
import { complaintSystemPrompt } from "./prompt.ts";

// One conversation turn: speech to text if needed, then the LLM, validated against the shared
// schema. Depends only on the provider ports, so Gemini and OpenAI are interchangeable.

const { $schema: _unused, ...LLM_TURN_SCHEMA } = z.toJSONSchema(LlmTurn) as Record<string, unknown>;

const NOT_UNDERSTOOD: Record<Language, string> = {
  en: "Sorry, I didn't quite get that. Could you tell me again what the problem is and where?",
  hi: "माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। क्या आप फिर से बता सकते हैं कि समस्या क्या है और कहाँ है?",
  // machine-translated from the English with Sarvam (sarvam-translate:v1)
  bn: "দুঃখিত, আমি ঠিক বুঝতে পারিনি। সমস্যাটা কী এবং কোথায়, দয়া করে আবার বলতে পারবেন?",
  gu: "માફ કરશો, મને તે બરાબર સમજાયું નહીં. શું તમે મને ફરીથી કહી શકશો કે સમસ્યા શું છે અને ક્યાં છે?",
  kn: "ಕ್ಷಮಿಸಿ, ನನಗೆ ಅದು ಸರಿಯಾಗಿ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಸಮಸ್ಯೆಯೇನೆಂದು ಮತ್ತು ಅದು ಎಲ್ಲಿದೆ ಎಂದು ಮತ್ತೊಮ್ಮೆ ಹೇಳಬಲ್ಲಿರಾ?",
  ml: "ക്ഷമിക്കണം, എനിക്കത് ശരിക്കും മനസ്സിലായില്ല. എന്താണ് പ്രശ്നമെന്നും എവിടെയാണെന്നും ദയവായി ഒന്നുകൂടി പറയാമോ?",
  mr: "माफ करा, मला ते नीट समजले नाही. समस्या काय आहे आणि ती कुठे आहे, हे तुम्ही मला पुन्हा सांगू शकाल का?",
  od: "ମାଫ୍ କରନ୍ତୁ, ମୁଁ ଠିକ୍ ଭାବରେ ବୁଝିପାରିଲି ନାହିଁ। ସମସ୍ୟାଟି କ'ଣ ଏବଂ କେଉଁଠାରେ ଅଛି, ଦୟାକରି ପୁଣି ଥରେ କହିବେ କି?",
  pa: "ਮੈਨੂੰ ਮਾਫ਼ ਕਰਨਾ, ਮੈਨੂੰ ਠੀਕ ਤਰ੍ਹਾਂ ਸਮਝ ਨਹੀਂ ਆਇਆ। ਕੀ ਤੁਸੀਂ ਮੈਨੂੰ ਦੁਬਾਰਾ ਦੱਸ ਸਕਦੇ ਹੋ ਕਿ ਸਮੱਸਿਆ ਕੀ ਹੈ ਅਤੇ ਕਿੱਥੇ ਹੈ?",
  ta: "மன்னிக்கவும், எனக்கு அது சரியாகப் புரியவில்லை. பிரச்சனை என்ன, எங்கே என்று மீண்டும் சொல்ல முடியுமா?",
  te: "క్షమించండి, నాకు సరిగ్గా అర్థం కాలేదు. సమస్య ఏమిటో మరియు ఎక్కడో మళ్ళీ చెప్పగలరా?",
  as: "দুঃখিত, মই সেইটো ভালদৰে বুজি পোৱা নাই। সমস্যাটো কি আৰু ক'ত হৈছে, আপুনি মোক পুনৰ ক'ব পাৰিবনে?",
  brx: "निमाहा, आं बेखौ मोजाङै बुजियाखैमोन। नोंथाङा आंखौ फिन खिन्थानो हागोन नामा जेंनाया मा आरो बबेयाव?",
  doi: "माफ करो, में ठीक ढंगै कन्नै नेईं समझेआ। क्या तुस मिगी परतियै दस्सी सकदे ओ जे समस्या केह् ऐ ते कुत्थै ऐ?",
  kok: "माफ कर, म्हाका तें सारकें कळ्ळें ना. समस्या कितें आनी खंय आसा तें तुमी म्हाका परत सांगूंक शकतले?",
  ks: "معٲفی، مےٚ سمجُک نہٕ یہِ پوٗرٕ پٲٹھۍ۔ کیا تو٘ہہِ ہیٚکِو مےٚ دوبارٕ ونِتھ زِ مسلہٕ کیٛاہ چھُ تہٕ کَتہِ چھُ؟",
  mai: "माफ़ करब, हमरा नीक जकाँ समझ मे नहिं आयल। अहाँ फेर सँ कहि सकैत छी कि समस्या की अछि आ कहाँ अछि?",
  mni: "ꯉꯥꯏꯍꯥꯛ, ꯑꯩꯍꯥꯛꯅ ꯃꯗꯨ ꯐꯖꯅ ꯈꯪꯈꯤꯗꯦ꯫ ꯈꯨꯗꯣꯡꯆꯥꯗꯕ ꯑꯗꯨ ꯀꯔꯤꯅꯣ ꯑꯃꯁꯨꯡ ꯀꯗꯥꯏꯗꯒꯤꯅꯣ ꯍꯥꯏꯕꯗꯨ ꯑꯩꯉꯣꯟꯗ ꯑꯃꯨꯛ ꯍꯟꯅ ꯍꯥꯏꯕꯤꯕ ꯌꯥꯒꯗ꯭ꯔꯥ?",
  ne: "माफ गर्नुहोला, मैले त्यो राम्ररी बुझिनँ। समस्या के हो र कहाँ हो, फेरि भन्न सक्नुहुन्छ?",
  sa: "क्षम्यताम्, अहं तत् सम्यक् न ज्ञातवती। कृपया पुनः वदतु समस्या का अस्ति कुत्र च?",
  sat: "ᱤᱧ ᱠᱷᱚᱱ ᱫᱩᱠᱷ ᱤᱧ ᱵᱩᱡᱷᱟᱹᱣ ᱫᱟᱲᱮᱭᱟᱫᱟ, ᱤᱧ ᱫᱚ ᱵᱟᱹᱧ ᱵᱩᱡᱷᱟᱹᱣ ᱫᱟᱲᱮᱭᱟᱫᱟ ᱾ ᱟᱢ ᱫᱚ ᱫᱚᱲᱦᱟᱛᱮᱢ ᱞᱟᱹᱭ ᱫᱟᱲᱮᱭᱟᱜᱼᱟ ᱪᱮᱫ ᱟᱱᱟᱴ ᱦᱩᱭ ᱟᱠᱟᱱᱟ ᱟᱨ ᱚᱠᱟᱨᱮ ?",
  sd: "माफ़ कर्यो, मूंखे उहो समिझ में न आयो। छा तव्हां मूंखे वरी ॿुधाई सघंदा आहियो त मसलो छा आहे ऐं किथे आहे?",
  ur: "معاف کیجیے، مجھے ٹھیک سے سمجھ نہیں آیا۔ کیا آپ مجھے دوبارہ بتا سکتی ہیں کہ مسئلہ کیا ہے اور کہاں ہے؟",
};

export type Logger = (message: string) => void;

// Speech-to-text on silence or background noise returns things like "<noise>", "[inaudible]" or "00:01".
// Those are not something the user said, so they are treated as "not understood".
const NOISE_ONLY = /^(?:\s|[<[(][^>\])]*[>\])]|\d{1,2}:\d{2}(?::\d{2})?|[.,!?…-])*$/u;
export const isNoiseTranscript = (text: string): boolean => NOISE_ONLY.test(text);

/** Portal-specific clean-up applied to every finished complaint, e.g. the iPGRS description rules. */
export type ComplaintFinalizer = (complaint: StructuredComplaint) => StructuredComplaint;

// Error text can carry model output or the user's own words (a JSON.parse error quotes the input), so log the kind only.
const errorSummary = (e: unknown): string => (e instanceof Error ? `${e.name}${"status" in e ? ` ${String((e as { status?: unknown }).status)}` : ""}` : typeof e);

export class ComplaintAgent {
  private readonly chat: JsonChatModel;
  private readonly transcriber: Transcriber;
  private readonly log: Logger;
  private readonly finalize: ComplaintFinalizer;

  constructor(chat: JsonChatModel, transcriber: Transcriber, options: { log?: Logger; finalize?: ComplaintFinalizer } = {}) {
    this.chat = chat;
    this.transcriber = transcriber;
    this.log = options.log ?? console.error;
    this.finalize = options.finalize ?? ((c) => c);
  }

  async turn(req: ConverseRequest): Promise<AgentTurn> {
    const transcript = await this.userText(req);
    if (!transcript) return this.notUnderstood(req.language, "");

    const request = {
      system: complaintSystemPrompt(req.language),
      messages: [...req.history, { role: "user" as const, text: transcript }],
      schema: LLM_TURN_SCHEMA,
    };
    // One retry on a provider or schema failure, then a clarifying question (TRD 6).
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const parsed = LlmTurn.safeParse(await this.chat.completeJson(request));
        if (parsed.success && (!parsed.data.ready || parsed.data.complaint)) {
          const complaint = parsed.data.complaint && this.finalize(parsed.data.complaint);
          return { ...parsed.data, complaint, transcript };
        }
        this.log(`llm attempt ${attempt}: invalid turn`);
      } catch (e) {
        this.log(`llm attempt ${attempt}: ${errorSummary(e)}`);
      }
    }
    return this.notUnderstood(req.language, transcript);
  }

  private async userText(req: ConverseRequest): Promise<string> {
    if (req.mode === "text") return req.text!.trim();
    try {
      const text = await this.transcriber.transcribe({ base64: req.audioBase64!, mimeType: req.audioMimeType! }, req.language);
      return isNoiseTranscript(text) ? "" : text;
    } catch (e) {
      this.log(`stt failed: ${errorSummary(e)}`);
      return "";
    }
  }

  private notUnderstood(language: Language, transcript: string): AgentTurn {
    return { reply: NOT_UNDERSTOOD[language], ready: false, complaint: null, transcript };
  }
}
