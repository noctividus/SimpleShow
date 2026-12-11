import { uid } from "uid"
import { aiSmartAction, aiSuggestions } from "../../stores"
import { getLLMManager } from "../llm/llmManager"

export class AiManager {
    static async processSTTChunk(chunk: { chunkWithOverlap: string; newWordsCount: number; confidence?: number }) {
        const match = await getLLMManager()?.detectMatch(chunk)
        if (!match?.content || !["quote", "announcement"].includes(match.type)) return
        const suggestion = { id: uid(5), timestamp: Date.now(), content: match.content, confidence: match.confidence, action: "suggestion" }
        aiSmartAction.set(suggestion)
        aiSuggestions.update(list => [suggestion, ...list.filter(a => a.content !== suggestion.content && Date.now() - a.timestamp < 300000)].slice(0, 15))
        setTimeout(() => aiSmartAction.update(a => a?.id === suggestion.id ? null : a), 30000)
    }
}
