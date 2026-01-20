
import { GoogleGenAI } from "@google/genai";

export class AIService {
  private static instance: AIService;
  
  private constructor() {}

  public static getInstance(): AIService {
    if (!AIService.instance) {
      AIService.instance = new AIService();
    }
    return AIService.instance;
  }

  public async enhancePrompt(rawPrompt: string): Promise<string> {
    try {
      // Khởi tạo instance mới ngay trước khi gọi để lấy key mới nhất
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: `Hãy đóng vai một đạo diễn hình ảnh chuyên nghiệp. Tối ưu hóa prompt sau đây để tạo video ngắn (TikTok/Reels) bằng Veo 3.1. Tập trung vào ánh sáng, chất liệu, góc quay dọc và sự mượt mà của chuyển động. Chỉ trả về prompt cuối cùng bằng tiếng Anh: "${rawPrompt}"`,
        config: {
          temperature: 0.7,
          thinkingConfig: { thinkingBudget: 2000 }
        }
      });
      return response.text || rawPrompt;
    } catch (error: any) {
      if (error.message?.includes("Requested entity was not found") || error.status === 404) {
        throw new Error("API_KEY_EXPIRED");
      }
      throw error;
    }
  }

  public async generateVideo(prompt: string, onUpdate: (progress: number) => void): Promise<{ url: string; blob: Blob }> {
    // Khởi tạo instance mới ngay trước khi gọi
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    let operation;
    try {
      operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: prompt,
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '9:16'
        }
      });
    } catch (error: any) {
      if (error.message?.includes("Requested entity was not found") || error.status === 404) {
        throw new Error("API_KEY_EXPIRED");
      }
      throw error;
    }

    let progress = 0;
    while (!operation.done) {
      progress = Math.min(progress + 8, 98);
      onUpdate(progress);
      await new Promise(resolve => setTimeout(resolve, 10000));
      
      const pollAi = new GoogleGenAI({ apiKey: process.env.API_KEY });
      try {
        operation = await pollAi.operations.getVideosOperation({ operation: operation });
      } catch (error: any) {
        if (error.message?.includes("Requested entity was not found") || error.status === 404) {
          throw new Error("API_KEY_EXPIRED");
        }
        throw error;
      }
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    if (!downloadLink) throw new Error("Không nhận được video từ server");

    const videoResponse = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
    const blob = await videoResponse.blob();
    const url = URL.createObjectURL(blob);
    
    onUpdate(100);
    return { url, blob };
  }
}
