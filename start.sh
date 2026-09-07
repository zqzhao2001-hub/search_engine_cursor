#!/bin/bash
# Web3 Trading Agent - 前后端分离启动脚本

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "⚡ Web3 Trading Agent 启动中..."
echo ""

# 启动后端
echo "🔧 启动后端 API (port 8000)..."
cd "$SCRIPT_DIR/backend"
python run.py &
BACKEND_PID=$!
echo "   后端 PID: $BACKEND_PID"

sleep 2

# 启动前端
echo "🎨 启动前端 (port 5173)..."
cd "$SCRIPT_DIR/frontend"
npm run dev &
FRONTEND_PID=$!
echo "   前端 PID: $FRONTEND_PID"

echo ""
echo "✅ 启动完成!"
echo "   前端: http://localhost:5173"
echo "   后端: http://localhost:8000"
echo ""
echo "按 Ctrl+C 停止所有服务"

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" SIGINT SIGTERM
wait
