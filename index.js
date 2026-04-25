const express = require("express");
const { TavilyClient } = require("tavily");
const cors = require("cors");
const OpenAI = require("openai");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const tavily = new TavilyClient({
  apiKey: process.env.TAVITY_API_KEY,
});

// Web search tool
async function tavilySearch({ query }) {
  const response = await tavily.search({
    query,
    search_depth: "basic",
    include_answer: true,
  });
  return response.answer;
}

// Chat memory
const messages = [
  {
    role: "system",
    content: `
You are an AI agent.

If the user asks about:
-weather, news, facts, people, current info → use tavilySearch
Never guess real-time information.
`
  },
];

app.post("/chat", async (req, res) => {
  try {
    const { message } = req.body;

    messages.push({ role: "user", content: message });

    const response = await openai.chat.completions.create({
      model: "gpt-4.1",
      messages,
      tools: [
        {
          type: "function",
          function: {
            name: "tavilySearch",
            description: "Search the web for real-time info",
            parameters: {
              type: "object",
              properties: {
                query: { type: "string" },
              },
              required: ["query"],
            },
          },
        },
      ],
      tool_choice: "auto",
    });

    const msg = response.choices[0].message;
    messages.push(msg);

    // Did AI call a tool?
    if (msg.tool_calls) {
      for (const tool of msg.tool_calls) {
        if (tool.function.name === "tavilySearch") {
          const args = JSON.parse(tool.function.arguments);

          const result = await tavilySearch(args);
          messages.push({
            role: "tool",
            tool_call_id: tool.id,
            content: result,
          });

          const final = await openai.chat.completions.create({
            model: "gpt-4.1",
            messages,
          });
          // console.log("final content:-", final);
          const finalText = final.choices[0].message.content;
          messages.push(final.choices[0].message);

          return res.json({ reply: finalText });
        }
      }
    }

    // No tool used
    return res.json({ reply: msg.content });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "AI failed" });
  }
});

app.listen(5000, () => {
  console.log("🚀 AI Agent running at http://localhost:5000");
});
