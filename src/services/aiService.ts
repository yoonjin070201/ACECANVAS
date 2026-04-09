import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

async function retryWithBackoff<T>(fn: () => Promise<T>, maxRetries = 3, initialDelay = 1000): Promise<T> {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      const isRetryable = error?.message?.includes('429') || 
                          error?.message?.includes('500') || 
                          error?.message?.includes('503') ||
                          error?.message?.includes('quota');
      
      if (isRetryable && i < maxRetries - 1) {
        // Exponential backoff with jitter
        const delay = initialDelay * Math.pow(2, i) + Math.random() * 1000;
        console.warn(`AI API error (attempt ${i + 1}), retrying in ${Math.round(delay)}ms...`, error);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export async function getFeedback(artworkDescription: string, studentDescription: string) {
  const fetchFeedback = () => ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `You are an art teacher. Provide constructive feedback to the student on their description of the artwork.
            
Artwork Description: ${artworkDescription}
Student Description: ${studentDescription}

Focus on how they can be more specific, descriptive, and observant. Keep it encouraging and under 100 words in Korean. Use a polite and warm tone.`
          }
        ]
      }
    ]
  });

  try {
    const response = await retryWithBackoff(fetchFeedback);
    
    if (!response.text) {
      return "죄송합니다. 현재 AI 도슨트가 작품을 분석하는 데 어려움을 겪고 있습니다. 잠시 후 다시 시도해 주세요.";
    }
    
    return response.text;
  } catch (error: any) {
    console.error("AI Feedback Error Details:", error);
    if (error?.message?.includes('429') || error?.message?.includes('quota')) {
      return "현재 접속자가 많아 AI 도슨트가 응답을 지연하고 있습니다. 잠시 후 [피드백 다시 받기] 버튼을 눌러주세요.";
    }
    return "시스템 일시 오류로 피드백을 생성하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  }
}

export async function generateArtworkImage(description: string) {
  const fetchImage = () => ai.models.generateContent({
    model: "gemini-2.5-flash-image",
    contents: [
      {
        role: "user",
        parts: [
          { text: `Create a high-quality artwork based on this description: ${description}. The style should match a classic oil painting in a museum.` },
        ],
      }
    ],
  });

  try {
    const response = await retryWithBackoff(fetchImage);

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    return null;
  } catch (error) {
    console.error("Image Generation Error:", error);
    return null;
  }
}

export async function analyzeArtwork(imageUrl: string) {
  const mimeType = imageUrl.split(';')[0].split(':')[1] || 'image/jpeg';
  const base64Data = imageUrl.split(',')[1];

  const fetchAnalysis = () => ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        role: "user",
        parts: [
          { text: "Analyze this artwork and provide the following information in JSON format: title (Korean), artist (Korean), year (approximate if unknown, Korean), description (detailed, Korean), and a list of 5-10 key visual keywords (Korean)." },
          { inlineData: { mimeType, data: base64Data } }
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          artist: { type: Type.STRING },
          year: { type: Type.STRING },
          description: { type: Type.STRING },
          keywords: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ["title", "artist", "year", "description", "keywords"]
      }
    }
  });

  try {
    const response = await retryWithBackoff(fetchAnalysis);
    const text = response.text;
    try {
      const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();
      return JSON.parse(jsonStr);
    } catch (parseError) {
      console.error("JSON Parse Error:", parseError, "Original text:", text);
      return {
        title: "알 수 없는 작품",
        artist: "미상",
        year: "알 수 없음",
        description: "작품 정보를 분석하는 중 오류가 발생했습니다.",
        keywords: ["미술", "감상"]
      };
    }
  } catch (error) {
    console.error("Analyze Artwork Error:", error);
    return {
      title: "알 수 없는 작품",
      artist: "미상",
      year: "알 수 없음",
      description: "작품 정보를 불러올 수 없습니다.",
      keywords: ["미술", "감상"]
    };
  }
}
