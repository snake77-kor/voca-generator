const STOPWORDS = new Set([
    'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with', 'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her', 'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up', 'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time', 'no', 'just', 'him', 'know', 'take', 'person', 'into', 'year', 'your', 'good', 'some', 'could', 'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only', 'come', 'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any', 'these', 'give', 'day', 'most', 'us', 'is', 'are', 'was', 'were', 'been', 'has', 'had', 'does', 'did', 'doing', 'why', 'where', 'should', 'would', 'could', 'may', 'might', 'must', 'shall'
]);

const extractWords = (content) => {
    // Extract words
    const words = content.match(/[a-zA-Z']{2,}/g) || [];
    const frequency = {};

    words.forEach(w => {
        let lower = w.toLowerCase();
        // Remove trailing 's or 't etc? Just keep simple for now.
        if (lower.length > 3 && !STOPWORDS.has(lower) && !/^\d+$/.test(lower)) {
            frequency[lower] = (frequency[lower] || 0) + 1;
        }
    });

    // Unique sorted by alphabetical
    return Object.keys(frequency).sort();
};

export const parseQuestions = (text) => {
    const lines = text.split('\n');
    const questions = [];
    let currentQ = null;

    lines.forEach(line => {
        const trimmed = line.trim();
        if (!trimmed) return;

        // Check for question number: "18.", " 18 .", "18)", "18번"
        // Allow leading spaces, optional space before dot/paren, and various separators
        const match = trimmed.match(/^\s*(\d{1,2})\s*[.)\]번\u2024]\s*(.*)$/);

        if (match) {
            // Save previous question
            if (currentQ) {
                questions.push({ ...currentQ });
            }
            // Start new question
            currentQ = {
                number: match[1],
                content: match[2] + '\n'
            };
        } else {
            if (currentQ) {
                currentQ.content += line + '\n';
            }
            // If currentQ is null (preamble), we verify if it looks like a question without number? 
            // For now, skip preamble to avoid "Start" or "Exam Title" appearing as a question.
        }
    });

    // Push last one
    if (currentQ) {
        questions.push(currentQ);
    }

    // Final structure: number, content, original_words
    return questions.map(q => ({
        ...q,
        extractedWords: extractWords(q.content)
    }));
};
