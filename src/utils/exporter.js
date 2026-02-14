import { saveAs } from 'file-saver';

export const exportToHtml = (phrasesByQuestion, title = 'Vocabulary List') => {
  const rows = phrasesByQuestion.map((q, idx) => {
    if (!q.words || q.words.length === 0) return '';

    // Header for the question
    const headerRow = `
      <div class="question-section" style="page-break-after: always; min-height: 90vh;">
        <h2 class="question-title">Question ${q.number}</h2>
        <div class="question-content" style="margin-bottom: 20px; color: #666; font-size: 0.9em; border-left: 3px solid #eee; padding-left: 10px;">
           ${q.content.substring(0, 150)}...
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 30%">Word / Idiom</th>
              <th style="width: 70%">Meaning</th>
            </tr>
          </thead>
          <tbody>
            ${q.words.map(w => `
              <tr>
                <td class="word-cell" style="font-weight: bold; font-size: 16px;">${w.word}</td>
                <td contenteditable="true" style="background: #fff;">${w.meaning || ''}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    return headerRow;
  }).join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>${title}</title>
      <style>
        body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; padding: 40px; max-width: 900px; margin: 0 auto; }
        h1 { text-align: center; color: #333; margin-bottom: 30px; }
        .question-section { margin-bottom: 20px; }
        .question-title { font-size: 1.5em; color: #000; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 20px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 1px solid #999; padding: 12px; text-align: left; }
        th { background-color: #eee; text-align: center; }
        tr { height: 40px; }
        
        @media print {
          body { padding: 20px; width: 100%; max-width: 100%; margin: 0; }
          .question-section { page-break-after: always; height: 100vh; }
          h1 { display: none; } 
          button { display: none; }
        }
      </style>
    </head>
    <body>
      <h1>${title}</h1>
      ${rows}
    </body>
    </html>
  `;

  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = "vocab_list.html";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
