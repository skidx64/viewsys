/**
 * Unified LLM caller for Viewsys Specialist Agents.
 * Supports Gemini (Google) and Claude (Anthropic) APIs.
 */
export async function callLLMParser(
  provider: "gemini" | "claude",
  apiKey: string,
  systemPrompt: string,
  filesPrompt: string
): Promise<any> {
  if (provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    const prompt = `${systemPrompt}\n\n${filesPrompt}`;
    const payload = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json"
      }
    };

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Gemini API returned HTTP ${response.status}: ${errText}`);
    }

    const result = await response.json();
    let text = result?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error("Empty completion from Gemini API");
    }

    text = text.trim();
    if (text.startsWith("```")) {
      text = text.replace(/^```(json)?/, "").replace(/```$/, "").trim();
    }

    return JSON.parse(text);
  } else {
    // Claude / Anthropic
    const url = "https://api.anthropic.com/v1/messages";
    
    // For Claude, we instruct it to return strict JSON in the prompt and system instructions.
    const systemInstruction = `${systemPrompt}\n\nYou MUST respond with a single, raw JSON object matching the requested schema. Do NOT wrap your response in markdown formatting (like \`\`\`json ... \`\`\`). Do NOT include any introductory or concluding text. Your response must be parseable by JSON.parse() directly.`;
    
    const payload = {
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 8192,
      messages: [{ role: "user", content: filesPrompt }],
      system: systemInstruction
    };

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Claude API returned HTTP ${response.status}: ${errText}`);
    }

    const result = await response.json();
    let text = result?.content?.[0]?.text;
    if (!text) {
      throw new Error("Empty completion from Claude API");
    }

    // Clean up markdown block if Claude ignores instructions and includes it anyway
    text = text.trim();
    if (text.startsWith("```")) {
      text = text.replace(/^```(json)?/, "").replace(/```$/, "").trim();
    }

    return JSON.parse(text);
  }
}
