import os
import google.generativeai as genai
import logging
import json

logger = logging.getLogger("query-optimizer")

class QueryOptimizer:
    def __init__(self):
        self.api_key = os.environ.get("GEMINI_API_KEY")
        self.model_name = "gemini-1.5-flash"
        self.initialized = False
        
        if self.api_key:
            try:
                genai.configure(api_key=self.api_key)
                self.model = genai.GenerativeModel(
                    model_name=self.model_name,
                    generation_config={
                        "temperature": 0.2,
                        "top_p": 0.95,
                        "top_k": 64,
                        "max_output_tokens": 2048,
                    }
                )
                self.initialized = True
                logger.info(f"QueryOptimizer initialized with model {self.model_name}")
            except Exception as e:
                logger.error(f"Failed to initialize QueryOptimizer: {e}")
        else:
            logger.warning("GEMINI_API_KEY not found in environment. QueryOptimizer will be disabled.")

    def optimize(self, query: str) -> dict:
        if not self.initialized:
            return {
                "success": False,
                "error": "Optimizer not initialized. GEMINI_API_KEY might be missing."
            }

        prompt = f"""
You are an expert Database Administrator (DBA) and SQL Optimization Engineer. 
Your task is to analyze the following SQL query and provide an enhanced, more efficient version of it.

### GOALS:
1. Reduce execution time.
2. Minimize resource usage (CPU/Memory).
3. Ensure the logic remains identical to the original query.

### ORIGINAL QUERY:
```sql
{query}
```

### INSTRUCTIONS:
- Provide the optimized query.
- Explain WHY these changes improve performance.
- Suggest specific indexes that would benefit this query.
- If the query is already optimal, explain why.

### OUTPUT FORMAT (JSON):
Return ONLY a JSON object with the following structure:
{{
    "optimized_query": "The new SQL query here",
    "explanation": "A concise explanation of changes",
    "index_suggestions": ["Index 1", "Index 2"],
    "performance_tips": ["Tip 1", "Tip 2"]
}}
"""

        try:
            response = self.model.generate_content(prompt)
            # Try to extract JSON from the response text
            text = response.text
            if "```json" in text:
                text = text.split("```json")[1].split("```")[0].strip()
            elif "{" in text:
                text = text[text.find("{"):text.rfind("}")+1]
            
            result = json.loads(text)
            return {
                "success": True,
                **result
            }
        except Exception as e:
            logger.error(f"Optimization failed: {e}")
            return {
                "success": False,
                "error": f"Failed to generate optimization: {str(e)}"
            }

optimizer = QueryOptimizer()
