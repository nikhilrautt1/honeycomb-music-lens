"""
Launcher script for Minimalist Fisheye Music Discovery Web App.
Runs FastAPI with Uvicorn and opens the web application in your default browser.
"""

import sys
import webbrowser
import threading
import time
import uvicorn

def open_browser():
    time.sleep(1.2)
    webbrowser.open("http://127.0.0.1:8000")

if __name__ == "__main__":
    print("=" * 60)
    print(" Minimalist Fisheye Music Discovery Web App")
    print(" Server: http://127.0.0.1:8000")
    print("=" * 60)
    threading.Thread(target=open_browser, daemon=True).start()
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=False)
