========================================================================
GYM MANAGER - WINDOWS 10/11 QUICK START GUIDE
========================================================================

1. REQUIREMENTS
---------------
- Windows 10 or Windows 11
- Python 3.10 or newer:
  Download from https://www.python.org/downloads/
  IMPORTANT: On the first installer screen, check "Add Python to PATH".
- Google Chrome (recommended; falls back to your default browser if absent)


2. CLONE THE REPOSITORY
-----------------------
Open Command Prompt or PowerShell where you want to store the app and run:

  git clone <YOUR_GITHUB_REPO_URL>
  cd gym_project_folder


3. CONFIGURE .env (FIRST TIME ONLY)
-----------------------------------
1. Open the "gym_manager" folder inside this repository.
2. Copy ".env.example" and rename the copy to ".env".
3. Right-click ".env" -> Open with Notepad, and fill in:
   - OWNER_PASSWORD    (at least 8 characters)
   - EMPLOYEE_PASSWORD (at least 8 characters)
   - BOT_TOKEN and CHAT_ID (optional, for Telegram expiry reminders):
     * Message @BotFather on Telegram, send /newbot, copy the token into BOT_TOKEN.
     * Start your bot, then open:
       https://api.telegram.org/bot<BOT_TOKEN>/getUpdates
       Copy your chat id number into CHAT_ID.
4. Save and close Notepad.
   (After the first successful start, you may delete OWNER_PASSWORD and
   EMPLOYEE_PASSWORD from .env; the database stores salted password hashes.)


4. CREATE A DESKTOP SHORTCUT FOR START.bat
------------------------------------------
1. Right-click "START.bat" in the main repository folder.
2. Click "Show more options" (on Windows 11) -> "Send to" -> "Desktop (create shortcut)".
3. Double-click the new "START.bat - Shortcut" on your Desktop whenever
   you want to launch Gym Manager.


5. STARTING AND STOPPING
------------------------
- Start: Double-click START.bat (or your Desktop shortcut).
  On first run it creates a Python virtual environment and installs packages.
  Once ready, it automatically opens http://127.0.0.1:8000 in Google Chrome.
  Keep the black console window open while using the app.
- Stop: Press Ctrl+C in the console window, or close the console window.


6. COMMON STARTUP ERRORS & SOLUTIONS
------------------------------------
- "Python 3.10 or newer is not installed or not on PATH"
  -> Install Python from python.org and check "Add Python to PATH", then
     re-open START.bat.

- "CONFIGURATION REQUIRED: .env file is missing"
  -> You forgot to create "gym_manager\.env" from ".env.example". Follow Step 3.

- "Config error: OWNER_PASSWORD in .env is not acceptable..."
  -> Passwords in .env must be at least 8 characters long.

- "Failed to install dependencies from requirements.txt"
  -> Check your internet connection and run START.bat again.

- "Gym Manager is already running at http://127.0.0.1:8000"
  -> The app is already running in another window. Open http://127.0.0.1:8000
     in Chrome instead of starting a second copy.
========================================================================
