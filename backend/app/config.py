import os
from dotenv import load_dotenv

load_dotenv()

LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://gpt-agent.cc/v1")
LLM_REASONING_MODEL = os.getenv("LLM_REASONING_MODEL", "claude-opus-4-6")
LLM_CHAT_MODEL = os.getenv("LLM_CHAT_MODEL", "claude-opus-4-6")
