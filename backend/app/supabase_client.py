import os

from dotenv import load_dotenv
from supabase import create_client

load_dotenv()  # .env 읽기

# 비밀 키로 연결 -> RLS 무시하고 표 · storage 접근
supabase = create_client(
    os.environ["SUPABASE_URL"],
    os.environ["SUPABASE_SECRET_KEY"],
)
