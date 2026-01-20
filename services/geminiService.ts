
import { GoogleGenAI } from "@google/genai";

export class GeminiService {
  private static instance: GeminiService;
  
  private constructor() {}

  public static getInstance(): GeminiService {
    if (!GeminiService.instance) {
      GeminiService.instance = new GeminiService();
    }
    return GeminiService.instance;
  }

  public async generateVideo(prompt: string, onUpdate: (progress: number) => void): Promise<{ url: string; blob: Blob }> {
    // Create a new GoogleGenAI instance right before making the initial API call
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    let operation;
    try {
      operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: prompt,
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '16:9'
        }
      });
    } catch (error: any) {
      // Check for key expiration or missing billing project error
      if (error.message?.includes("Requested entity was not found")) {
        throw new Error("API_KEY_EXPIRED");
      }
      throw error;
    }

    let progress = 0;
    while (!operation.done) {
      // Fake progress increment for UI feedback since Veo operations don't provide numeric progress
      progress = Math.min(progress + 5, 95);
      onUpdate(progress);
      
      await new Promise(resolve => setTimeout(resolve, 10000));
      
      // Create a new GoogleGenAI instance right before each polling API call to ensure fresh credentials
      const pollAi = new GoogleGenAI({ apiKey: process.env.API_KEY });
      try {
        operation = await pollAi.operations.getVideosOperation({ operation: operation });
      } catch (error: any) {
        if (error.message?.includes("Requested entity was not found")) {
          throw new Error("API_KEY_EXPIRED");
        }
        throw error;
      }
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    if (!downloadLink) {
      throw new Error("No video generated in response");
    }

    // Fetch the MP4 bytes using the injected API key
    const videoResponse = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
    const blob = await videoResponse.blob();
    const url = URL.createObjectURL(blob);
    
    onUpdate(100);
    return { url, blob };
  }
}
