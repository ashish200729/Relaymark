# Take-home: the missing events
Below is a real problem that developers have. Design, build and deploy a product that solves it. We won’t tell you what the product should look like, because working that out is part of the assignment. Use AI as heavily as you like. You’ll be judged on your product thinking, how beautiful and usable the result is, your system design and how well you direct AI.
At a glance
	
Deadline	5 days from the day you receive this
Effort	About 10–12 hours. Cut scope rather than going far past this
Stack	Your choice, on free tiers where possible
AI tools	Any. Save your sessions from the first prompt, because you will submit them
You submit	Live URL, GitHub repo, demo video, AI sessions, Paxel report
A smaller product that works end to end beats a large one that half works. If you leave something out, tell us why.
The problem
Riya is one of three engineers at a small online store. Stripe tells her app when someone pays, Shopify when an order changes and GitHub when code ships. Each one does it by sending an HTTP request to her server.
Last night her server was down for 20 minutes. This morning a customer wrote in: they paid, but their order never arrived. Riya doesn’t know which events she missed, how many customers are affected or how to get those events back. She is searching through logs, and the services that sent the events each behave differently when a delivery fails.
It will happen again, and next month she’ll add two more services and a second app that needs the same events.
Build the product that means Riya never has a morning like this again.
What to build
How it works is up to you. With the deployed version, Riya must be able to:
1.  Trust that nothing goes missing, even when her own server is down.
2.  Recover from short outages without doing anything.
3.  Know when something needs her, because it couldn’t fix itself.
4.  See exactly what happened to any event: what arrived, where it went, and what came back each time.
5.  Get missed events back, whether it’s one or hundreds.
6.  Send the same event to more than one app, without one app’s problems affecting another.

We also need to try all this without setting up a server. Include a simple way to send sample events and to make the receiving app succeed, fail or respond slowly.
Then add one thing we didn’t ask for that you think would matter most to Riya. Tell us how you chose it.
Research is part of the work. Look at how people handle this today, including existing products, and form your own view of what they get wrong.
You can skip billing, teams, roles and a marketing site.
What we look at
Area	Weight	What we want to see
Product thinking	25%	You understood Riya’s problem, set clear priorities and can defend what you cut
Design and craft	25%	It is beautiful, has a point of view and makes a stressful moment easy to handle
System design	20%	Accepted events are not lost, and failures are handled on purpose
AI skills	20%	Clear direction, checking the output, catching mistakes, raising the quality
Code quality	10%	Readable code, and tests on the parts that would hurt most if they broke
We do not score token count, number of prompts or lines of code.
It must not look like AI slop
AI can produce an average-looking dashboard in minutes, and that is the starting point, not the finish. We want something you’d be proud to put your name on.
We will mark down:
• An untouched component library or template with a default theme
• Purple gradients, glowing cards, emoji as icons and other decoration with no purpose
• Vague copy such as “Supercharge your workflow”
• Charts, stats or buttons that are fake or do nothing
• Screens where everything has the same visual weight
We will reward:
• A look you chose on purpose: type, color, spacing and motion that suit this product
• Screens that show the most important thing first
• Plain, specific words, especially in errors and empty states
• Real detail with messy data: long payloads, hundreds of events, nothing at all
• Care on a phone, with a keyboard and while things load
Write two short documents
Keep each to about one page, in your own words.
PRODUCT.md
• What is Riya’s real problem, and what is the most important thing she needs to do?
• How do people solve this today, and what do you do differently?
• What did you add that we didn’t ask for, and which ideas did you reject?
• What look and feel were you going for, and what did you change from the AI’s first version?
• What would you build next, and how would you know it worked?
ARCHITECTURE.md
• A diagram of an event’s path from arrival to delivery
• Your data model
• What happens if your app crashes in the middle of a delivery?
• Can an app receive the same event twice? What should its developer do about that?
• How do you stop one slow app from delaying the others?
• What breaks first at 100 times the traffic, and what would you change?
How we will test it
• Send 100 events within 10 seconds and check that every accepted one is recorded
• Make the receiving app fail, watch what happens, then bring it back and recover the events
• Send one event to a healthy app and a failing one
• Use the product without instructions, on a laptop and on a phone
Before you choose a host, check its limits on background jobs and scheduled work. The web app and the delivery worker do not have to run in the same place.
Show us how you worked with AI
Put these three things in an /ai folder in your repo. Rough prompts and dead ends are fine, so please don’t tidy them up.
1. Your raw sessions: /ai/sessions

Include every session for this project, exported or copied from your tool. Claude Code keeps them in ~/.claude/projects/ and Codex in ~/.codex/sessions/. For other tools, export the chats as text or Markdown. Remove API keys, passwords and personal data before you commit.

2. Your Paxel report: /ai/paxel-report.pdf

Paxel is a free Y Combinator tool that reads your AI coding sessions and reports on how you build. It supports Claude Code, Codex CLI, Cursor, Gemini CLI, VS Code Copilot and others.
1.  Build in a new folder used only for this assignment.
2.  Start Docker and sign in to Paxel with a Y Combinator account.
3.  When you finish building, run this inside the project folder, so that it covers only this project:

cd ~/path/to/your-project && curl -fsSL https://paxel.ycombinator.com/upload.sh | bash

4.  Allow 15–30 minutes. Paxel emails you when the report is ready.
5.  Save the whole report for this project as a PDF, or as full-page screenshots. Include:

    ◦ The five dimensions: steering, execution, engineering, product instinct and planning
    ◦ Your archetype
    ◦ Decision patterns
    ◦ Growth edge
    ◦ Habit stats, such as model mix, planning share and prompt length
Send the report for this project, not your overall profile, which can include other work.
Paxel sends excerpts of your prompts and the AI’s replies to outside AI providers, and uploads scores, summaries and git details to YC. Read its privacy policy first. If you would rather not use it, or your tool isn’t supported, say so in PROMPTS.md. Your raw sessions are enough and you won’t lose marks.

3. Your own notes: /ai/PROMPTS.md

Pick these moments from your sessions. For each, paste the prompt and add two or three sentences.
• The prompt that shaped the product or architecture most
• A time the AI was wrong, how you noticed and what you did
• A prompt that failed, and how you rewrote it
• A decision you made against the AI’s suggestion
• Any rules files, skills or agent setup you used, and why
Also list the tools and models you used, and one thing in Paxel’s report that you disagree with.
What to submit
Reply to the message this came in with your links. Check each one in a private browser window first.
[ ] Live URL on Vercel or any other host, with a demo login if it needs one. Keep it running for 14 days
[ ] GitHub repo with your real commit history, not one final commit
[ ] README.md with setup steps, environment variables and known problems
[ ] PRODUCT.md and ARCHITECTURE.md
[ ] /ai folder with your sessions, Paxel report and PROMPTS.md
[ ] Demo video, 5 minutes at most: send an event, make it fail, recover it, then explain one decision you’re proud of
[ ] Hours spent, roughly. This won’t affect your score
Rules
• Work alone. AI, open-source libraries and public docs are all fine.
• Build the core yourself. Don’t put a new interface on an existing product that already solves this. General queues, databases and job runners are fine.
• Learn from other products, but don’t copy their design or branding.
• Use only made-up data.
• Your code stays yours. We will use it only to assess your application.
What happens next
If we move forward, we’ll set up a 45-minute call. You’ll walk us through the code and make a small change live, using your usual AI tools.
If something is unclear, ask. If you can’t wait for an answer, make a sensible assumption and note it in the README.
