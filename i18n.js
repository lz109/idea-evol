(function () {
  "use strict";

  const LANGUAGE_KEY = "pitch-language";
  const supported = ["zh-Hans", "en", "zh-Hant"];
  const browserLanguage = navigator.language || "zh-CN";
  const detected = browserLanguage.startsWith("en") ? "en" : browserLanguage.includes("TW") || browserLanguage.includes("HK") || browserLanguage.includes("Hant") ? "zh-Hant" : "zh-Hans";
  let sessionLanguage = null;
  try {
    const session = JSON.parse(localStorage.getItem("info-day-pitch-lab-v2"));
    sessionLanguage = session?.participant?.interfaceLanguage || (session?.screen && session.screen !== "welcome" ? session.language : null);
  } catch (_) {
    sessionLanguage = null;
  }
  const storedLanguage = localStorage.getItem(LANGUAGE_KEY);
  const language = supported.includes(sessionLanguage) ? sessionLanguage : supported.includes(storedLanguage) ? storedLanguage : detected;
  localStorage.setItem(LANGUAGE_KEY, language);
  document.documentElement.lang = language;

  const translations = {
    "Venture Engineering Lab 首頁": ["Venture Engineering Lab 首页", "Venture Engineering Lab home"],
    "參加者識別碼": ["参与者识别码", "Participant code"],
    "語言": ["语言", "Language"],
    "選擇語言": ["选择语言", "Choose language"],
    "選擇你的體驗語言": ["选择你的体验语言", "Choose your experience language"],
    "開始後不能更改語言": ["开始后不能更改语言", "Language cannot be changed after you start"],
    "瀏覽 I-School 官網": ["浏览 I-School 官网", "Visit the I-School website"],
    "你的 idea，": ["你的 idea，", "Your idea deserves"],
    "值得被": ["值得被", "to become "],
    "實現": ["实现", "real"],
    "很多 I-School 新生帶著自己的 startup idea 和 project 走進校園。我們希望陪你在四年中把模糊的靈感，逐步變成能創造真實影響的方案。": ["许多 I-School 新生带着自己的 startup idea 和 project 走进校园。我们希望陪你在四年中把模糊的灵感，逐步变成能创造真实影响的方案。", "Many freshmen arrive with startup ideas. In I-School, we help turn those sparks into real impact."],
    "讓別人看見你的想法": ["让别人看见你的想法", "Make your idea visible"],
    "Pitch 幫助你說清楚：真正的問題是什麼、你的方案為何值得嘗試。": ["Pitch 帮助你说清楚：真正的问题是什么、你的方案为何值得尝试。", "A pitch helps you explain the real problem and why your solution deserves to be tried."],
    "從 idea 到 impact": ["从 idea 到 impact", "From idea to impact"],
    "透過跨學科、項目制和動手實踐，在四年中持續 ideate、refine、prototype 和 pitch。": ["通过跨学科、项目制和动手实践，在四年中持续 ideate、refine、prototype 和 pitch。", "Through interdisciplinary, project-based, hands-on learning, keep ideating, refining, prototyping and pitching across four years."],
    "挑戰 75 分，贏取獎品": ["挑战 75 分，赢取奖品", "Score 75 to win a prize"],
    "Instructions · 參與說明": ["Instructions · 参与说明", "Instructions"],
    "Pitch Challenge 活動指南": ["Pitch Challenge 活动指南", "Pitch Challenge Guide"],
    "歡迎參加 Pitch Challenge！請提交一個你自己的創意，簡要說明你發現的問題以及提出的解決方案。提交後，你將獲得即時評分與 Feedback，並可以選擇修改目前的 idea、提交一個全新的 idea，或保留原版。流程還包括一份簡短的 5 題問卷，用來了解你對第一輪書面 AI Feedback 的看法。完成挑戰後，如果你的最終得分達到 75 分或以上，請截圖保存成績頁面，並向現場工作人員出示截圖兌換獎品。": ["欢迎参加 Pitch Challenge！请提交一个你自己的创意，简要说明你发现的问题以及提出的解决方案。提交后，你将获得即时评分与 Feedback，并可以选择修改目前的 idea、提交一个全新的 idea，或保留原版。流程还包括一份简短的 5 题问卷，用来了解你对第一轮书面 AI Feedback 的看法。完成挑战后，如果你的最终得分达到 75 分或以上，请截图保存成绩页面，并向现场工作人员出示截图兑换奖品。", "Welcome to the Pitch Challenge! Submit an original idea that briefly explains a problem you have identified and your proposed solution. After submitting, you will receive an instant score and feedback, and you may choose to revise your current idea, submit a completely new idea, or keep the original version. The experience also includes a short five-item survey about the written AI feedback you receive after Round 1. If your final score is 75 or above, take a screenshot of your results page and show it to event staff to claim a prize."],
    "歡迎參加 Pitch Challenge！想像你擁有充足的資源，並可以用一年時間創業：你最想創辦什麼？請提交一個自己的創意，簡要說明你想服務的用戶、他們面對的問題，以及你的解決方案。提交後，你將獲得即時評分與 Feedback，並可以選擇修改目前的 idea、提交一個全新的 idea，或保留原版。流程還包括一份簡短的 5 題問卷，用來了解你對第一輪書面 AI Feedback 的看法。完成挑戰後，如果你的最終得分達到 75 分或以上，請截圖保存成績頁面，並向現場工作人員出示截圖兌換獎品。": ["欢迎参加 Pitch Challenge！想象你拥有充足的资源，并可以用一年时间创业：你最想创办什么？请提交一个自己的创意，简要说明你想服务的用户、他们面对的问题，以及你的解决方案。提交后，你将获得即时评分与 Feedback，并可以选择修改目前的 idea、提交一个全新的 idea，或保留原版。流程还包括一份简短的 5 题问卷，用来了解你对第一轮书面 AI Feedback 的看法。完成挑战后，如果你的最终得分达到 75 分或以上，请截图保存成绩页面，并向现场工作人员出示截图兑换奖品。", "Welcome to the Pitch Challenge! Imagine you have abundant resources and one year to build a venture: what would you most like to create? Submit your own idea and briefly explain the users you want to serve, the problem they face and your solution. After submitting, you will receive an instant score and Feedback, and may revise your current idea, submit a completely new idea or keep the original. The experience also includes a short five-item survey about the written AI Feedback you receive after Round 1. If your final score is 75 or above, take a screenshot of your results page and show it to event staff to claim a prize."],
    "請盡量提交自己的原創想法。整個挑戰大約需要 5–8 分鐘。": ["请尽量提交自己的原创想法。整个挑战大约需要 5–8 分钟。", "Please submit your own original idea whenever possible. The challenge takes approximately 5–8 minutes."],
    "開始前，先了解這個體驗。": ["开始前，先了解这个体验。", "Before you begin, learn how it works."],
    "我們設計這個 Pitch Challenge，幫助你把一個初步想法說清楚、取得 Feedback，並嘗試把它改得更有說服力。": ["我们设计这个 Pitch Challenge，帮助你把一个初步想法说清楚、获得 Feedback，并尝试让它更有说服力。", "We designed this Pitch Challenge to help you articulate an early idea, receive feedback and make it more convincing."],
    "How to participate": ["如何参与", "How to participate"],
    "寫出 Pitch": ["写出 Pitch", "Write your Pitch"],
    "先 identify 一個真實問題，再說明你的 solution。": ["先 identify 一个真实问题，再说明你的 solution。", "First identify a real problem, then explain your solution."],
    "查看 Feedback": ["查看 Feedback", "Review your Feedback"],
    "選擇是否修改": ["选择是否修改", "Choose whether to revise"],
    "你可以提交第二版，也可以跳過第二輪。": ["你可以提交第二版，也可以跳过第二轮。", "You can submit a second version or skip Round 2."],
    "我明白了，開始挑戰": ["我明白了，开始挑战", "Got it—start the challenge"],
    "本機資料": ["本机数据", "Local data"],
    "我的提交記錄": ["我的提交记录", "My submission record"],
    "關閉": ["关闭", "Close"],
    "每位參與者最多提交兩輪；完成後不能重新開始或再次刷分。": ["每位参与者最多提交两轮；完成后不能重新开始或再次刷分。", "Each participant may submit at most two rounds and cannot restart after completion."],
    "把一個想法，": ["把一个想法，", "Make an idea"],
    "變得更": ["变得更", "more "],
    "有說服力": ["有说服力", "convincing"],
    "。": ["。", "."],
    "體驗流程": ["体验流程", "Experience flow"],
    "寫下想法": ["写下想法", "Write your idea"],
    "獲得回饋": ["获得反馈", "Get feedback"],
    "再次挑戰": ["再次挑战", "Try again"],
    "我已閱讀": ["我已阅读", "I have read the"],
    "，並自願同意參與及記錄我的回答。": ["，并自愿同意参与及记录我的回答。", "and voluntarily agree to participate and have my responses recorded."],
    "我已閱讀研究參與及資料私隱同意書，並自願同意參與及記錄我的回答。": ["我已阅读研究参与及数据隐私同意书，并自愿同意参与及记录我的回答。", "I have read the Research Participation & Data Privacy Consent and voluntarily agree to participate and have my responses recorded."],
    "開始體驗": ["开始体验", "Start experience"],
    "關於你": ["关于你", "About you"],
    "先認識一下": ["先认识一下", "A little about you"],
    "今天你以什麼身份來？": ["今天你以什么身份参加？", "Which best describes you today?"],
    "只需一題，不需要姓名或電郵。": ["只需回答一题，无需姓名或邮箱。", "Just one question—no name or email needed."],
    "你的身份": ["你的身份", "Your role"],
    "必填": ["必填", "Required"],
    "高中生": ["高中生", "High school student"],
    "本科生": ["本科生", "Undergraduate student"],
    "研究生": ["研究生", "Postgraduate student"],
    "家長": ["家长", "Parent"],
    "教師／教育工作者": ["教师／教育工作者", "Teacher / educator"],
    "創業者": ["创业者", "Founder / entrepreneur"],
    "業界人士": ["业界人士", "Industry professional"],
    "港大校友": ["港大校友", "HKU graduate"],
    "其他訪客": ["其他访客", "Other visitor"],
    "建立匿名體驗": ["创建匿名体验", "Create anonymous session"],
    "正在建立匿名體驗…": ["正在创建匿名体验…", "Creating anonymous session…"],
    "本機預覽：資料未寫入伺服器": ["本机预览：数据未写入服务器", "Local preview: data was not saved to the server"],
    "暫時無法連接服務，請稍後再試。": ["暂时无法连接服务，请稍后再试。", "The service is temporarily unavailable. Please try again."],
    "查看第一輪 Feedback": ["查看第一轮 Feedback", "View Round 1 Feedback"],
    "第二輪 · 最後一次": ["第二轮 · 最后一次", "Round 2 · Final attempt"],
    "第一輪 · 初稿": ["第一轮 · 初稿", "Round 1 · First draft"],
    "讓你的 pitch 更進一步。": ["让你的 pitch 更进一步。", "Take your pitch further."],
    "你的 idea 是什麼？": ["你的 idea 是什么？", "What is your idea?"],
    "描述一個你注意到的問題和可能的解決方案，最多 500 字。你的想法不需要完整成熟，也沒有唯一正確答案。": ["描述一个你注意到的问题和可能的解决方案，最多 500 字。你的想法不需要完整成熟，也没有唯一正确答案。", "Describe a problem you have noticed and a possible solution in no more than 500 words. Your idea does not need to be fully developed, and there is no single correct answer."],
    "寫作提示": ["写作提示", "Writing prompts"],
    "用戶：": ["用户：", "User:"],
    "誰會使用你的方案，或從中受益？": ["谁会使用你的方案，或从中受益？", "Who will use or benefit from your solution?"],
    "痛點：": ["痛点：", "Pain point:"],
    "他們遇到了什麼具體問題，為什麼值得解決？": ["他们遇到了什么具体问题，为什么值得解决？", "What specific problem do they face, and why is it worth solving?"],
    "解決方案：": ["解决方案：", "Solution:"],
    "你的想法將如何解決這個問題？": ["你的想法将如何解决这个问题？", "How will your idea solve this problem?"],
    "價值創造：": ["价值创造：", "Value creation:"],
    "你的方案會帶來什麼改善或價值？": ["你的方案会带来什么改善或价值？", "What improvement or value will your solution create?"],
    "最多 500 字": ["最多 500 字", "Maximum 500 words"],
    "語音輸入": ["语音输入", "Voice input"],
    "錄音轉成文字後仍可修改；活動現場建議使用設備內建麥克風。": ["录音转成文字后仍可修改；活动现场建议使用设备内置麦克风。", "You can edit the transcript. At the event, use your device's built-in microphone for the most reliable experience."],
    "錄音語言": ["录音语言", "Spoken language"],
    "普通話": ["普通话", "Mandarin"],
    "粵語": ["粤语", "Cantonese"],
    "國語（繁體）": ["国语（繁体）", "Mandarin (Traditional Chinese)"],
    "開始語音輸入": ["开始语音输入", "Start voice input"],
    "停止語音輸入": ["停止语音输入", "Stop voice input"],
    "最長錄音 90 秒；轉寫內容不會自動提交。": ["最长录音 90 秒；转写内容不会自动提交。", "Record for up to 90 seconds. The transcript will not be submitted automatically."],
    "正在連接語音服務…": ["正在连接语音服务…", "Connecting to voice transcription…"],
    "正在連接香港區域的即時轉寫服務…": ["正在连接香港区域的实时转写服务…", "Connecting to real-time transcription in Hong Kong…"],
    "連接語音服務逾時，請重新嘗試。": ["连接语音服务超时，请重试。", "Connecting to voice transcription timed out. Please try again."],
    "正在完成轉寫…": ["正在完成转写…", "Finishing transcription…"],
    "正在完成最後一段文字…": ["正在完成最后一段文字…", "Finishing the last section…"],
    "已轉成文字。請檢查並修改後再提交。": ["已转成文字。请检查并修改后再提交。", "Transcription complete. Review and edit it before submitting."],
    "此瀏覽器暫不支援錄音，請使用文字輸入或更新瀏覽器。": ["此浏览器暂不支持录音，请使用文字输入或更新浏览器。", "This browser does not support recording. Please type your idea or update the browser."],
    "需要允許麥克風權限才能使用語音輸入。": ["需要允许麦克风权限才能使用语音输入。", "Microphone permission is required for voice input."],
    "正在取得麥克風權限…": ["正在获取麦克风权限…", "Requesting microphone access…"],
    "麥克風已連接，正在連接即時轉寫服務…": ["麦克风已连接，正在连接实时转写服务…", "Microphone connected. Connecting to live transcription…"],
    "需要允許麥克風權限才能使用語音輸入。請在瀏覽器網站設定中允許麥克風。": ["需要允许麦克风权限才能使用语音输入。请在浏览器网站设置中允许麦克风。", "Microphone permission is required. Allow microphone access in this site's browser settings."],
    "找不到可用的麥克風。請連接或啟用麥克風後再試。": ["找不到可用的麦克风。请连接或启用麦克风后再试。", "No microphone was found. Connect or enable a microphone and try again."],
    "無法讀取麥克風。請關閉正在使用麥克風的其他程式，並在瀏覽器中選擇正確的輸入裝置。": ["无法读取麦克风。请关闭正在使用麦克风的其他程序，并在浏览器中选择正确的输入设备。", "The microphone could not be read. Close other apps using it and select the correct input device in your browser."],
    "無法開始錄音。請檢查瀏覽器的麥克風權限和輸入裝置。": ["无法开始录音。请检查浏览器的麦克风权限和输入设备。", "Recording could not start. Check the browser's microphone permission and input device."],
    "麥克風已中斷。請檢查輸入裝置後再試。": ["麦克风已中断。请检查输入设备后再试。", "The microphone disconnected. Check the input device and try again."],
    "無法連接即時轉寫服務，請稍後再試。": ["无法连接实时转写服务，请稍后再试。", "Live transcription could not be reached. Please try again later."],
    "無法開始錄音，請重新嘗試或使用文字輸入。": ["无法开始录音，请重试或使用文字输入。", "Recording could not start. Please try again or type your idea."],
    "沒有辨識到語音，請靠近麥克風再試一次。": ["没有识别到语音，请靠近麦克风再试一次。", "No speech was detected. Please move closer to the microphone and try again."],
    "錄音檔案過大，請縮短內容後再試。": ["录音文件过大，请缩短内容后重试。", "The recording is too large. Please make it shorter and try again."],
    "轉寫時間較長，請重新錄音或改用文字輸入。": ["转写时间较长，请重新录音或改用文字输入。", "Transcription is taking too long. Please record again or type your idea."],
    "無法完成轉寫，已保留目前辨識到的文字。": ["无法完成转写，已保留目前识别到的文字。", "Transcription could not finish. The text already recognized has been kept."],
    "即時轉寫已中止，已保留目前辨識到的文字。": ["实时转写已中止，已保留目前识别到的文字。", "Real-time transcription stopped. The text already recognized has been kept."],
    "無法開始即時轉寫，請重新嘗試或使用文字輸入。": ["无法开始实时转写，请重试或使用文字输入。", "Real-time transcription could not start. Please try again or type your idea."],
    "正在整理 Feedback…": ["正在整理 Feedback…", "Preparing your Feedback…"],
    "我們正在閱讀你的 Pitch，並準備簡潔、可行動的 Feedback。": ["我们正在阅读你的 Pitch，并准备简洁、可执行的 Feedback。", "We are reading your Pitch and preparing concise, actionable Feedback."],
    "第二輪結果": ["第二轮结果", "Round 2 results"],
    "第一輪回饋": ["第一轮反馈", "Round 1 feedback"],
    "你的第二版已完成評估。": ["你的第二版已完成评估。", "Your second version has been evaluated."],
    "保留核心，再讓內容更具體。": ["保留核心，再让内容更具体。", "Keep the core idea and make the details more concrete."],
    "🎁 你已達到獎品門檻！": ["🎁 你已达到奖品门槛！", "🎁 You unlocked a prize!"],
    "向現場工作人員展示這個結果即可領獎。": ["向现场工作人员展示这个结果即可领奖。", "Show this result to an event staff member to claim it."],
    "挑戰完成，謝謝你把 idea 說出來。": ["挑战完成，感谢你分享 idea。", "Challenge complete—thank you for sharing your idea."],
    "參考 Feedback，第二輪還有一次提升機會。": ["参考 Feedback，第二轮还有一次提高分数的机会。", "Use the Feedback—Round 2 gives you one more chance to improve."],
    "查看兩輪結果": ["查看两轮结果", "Compare both rounds"],
    "修改我的 pitch": ["修改我的 pitch", "Revise my pitch"],
    "修改並提交第二輪": ["修改并提交第二轮", "Revise and submit Round 2"],
    "跳過第二輪，完成體驗": ["跳过第二轮，完成体验", "Skip Round 2 and finish"],
    "讓校園剩食找到下一位需要的人": ["让校园剩余食物找到下一个需要的人", "Match surplus campus food with someone who needs it"],
    "用同伴配對降低新生求助門檻": ["通过同伴配对降低新生求助门槛", "Make it easier for new students to seek help through peer matching"],
    "把等候時間變成個人化健康提醒": ["把等候时间变成个性化健康提醒", "Turn waiting time into personalised health reminders"],
    "連結長者與附近的日常支援": ["连接长者与附近的日常支持", "Connect older people with nearby everyday support"],
    "兩輪挑戰完成！": ["两轮挑战完成！", "You completed both rounds!"],
    "第一輪已完成！": ["第一轮已完成！", "Round 1 complete!"],
    "你的第一輪提交和跳過第二輪的選擇已記錄。": ["你的第一轮提交和跳过第二轮的选择已记录。", "Your Round 1 submission and decision to skip Round 2 have been recorded."],
    "第一輪分數": ["第一轮分数", "Round 1 score"],
    "你選擇了不提交第二輪。": ["你选择了不提交第二轮。", "You chose not to submit a second round."],
    "返回填寫第二輪": ["返回填写第二轮", "Return to Round 2"],
    "你的兩份 idea 已經以匿名編號配對記錄。": ["你的两份 idea 已通过匿名编号配对记录。", "Your two ideas have been matched using your anonymous code."],
    "第一輪": ["第一轮", "Round 1"],
    "初稿分數": ["初稿分数", "First-draft score"],
    "第二輪": ["第二轮", "Round 2"],
    "你的匿名體驗編號": ["你的匿名体验编号", "Your anonymous session code"],
    "謝謝你的參與": ["感谢你的参与", "Thank you for taking part"],
    "你的研究記錄已安全傳送；本機只保留一份恢復進度用的副本。": ["你的研究记录已安全传送；本机只保留一份用于恢复进度的副本。", "Your research record was sent securely; this device keeps only a recovery copy."],
    "查看我的資料記錄": ["查看我的数据记录", "View my data record"],
    "尚未建立匿名體驗。": ["尚未创建匿名体验。", "No anonymous session has been created."],
    "尚未提交": ["尚未提交", "Not submitted"],
    "匿名編號": ["匿名编号", "Anonymous code"],
    "參與者身份": ["参与者身份", "Participant role"],
    "目前狀態": ["目前状态", "Current status"],
    "已選擇跳過第二輪": ["已选择跳过第二轮", "Round 2 skipped"],
    "已完成兩輪": ["已完成两轮", "Both rounds completed"],
    "等待第二輪決定": ["等待第二轮决定", "Awaiting Round 2 decision"],
    "匿名編號已複製": ["匿名编号已复制", "Anonymous code copied"],
    "你已經把問題對象和解決方向連在一起，讀者能快速理解 idea 的核心。": ["你已经把问题对象和解决方向联系起来，读者能快速理解 idea 的核心。", "You connect the target audience with the solution, so readers can quickly understand the core idea."],
    "下一版請加入一個具體使用情境，並用一句話說明你的方案比現有做法好在哪裡。": ["下一版请加入一个具体使用场景，并用一句话说明你的方案比现有做法好在哪里。", "In the next version, add a specific use case and explain in one sentence why your solution is better than current options."],
    "新版加入了更明確的情境，論點更集中。再補一個可量度成果，pitch 會更完整。": ["新版加入了更明确的场景，论点更集中。再补充一个可衡量的成果，pitch 会更完整。", "The new version has a clearer context and tighter argument. Add one measurable outcome to make the pitch more complete."],
    "這是一個有潛力的起點：你留意到真實需要，也提出了能讓人想像的方向。": ["这是一个有潜力的起点：你注意到真实需求，也提出了让人可以想象的方向。", "This is a promising start: you identified a real need and proposed a direction people can imagine."],
    "你可以再向前一步：挑選最重要的一位使用者，讓他們的需要成為整個故事的主線。": ["你可以再进一步：选择最重要的一位用户，让他们的需求成为整个故事的主线。", "Take it one step further: choose your most important user and make their need the main thread of the story."],
    "你成功令故事更聚焦，也更容易讓人產生共鳴。下一步可以大膽說出你期待的影響。": ["你成功让故事更聚焦，也更容易引起共鸣。下一步可以大胆说出你期待的影响。", "You made the story more focused and relatable. Next, state the impact you expect with confidence."],
    "你的 problem 和 solution 已有清楚連結，也留下了值得繼續探索的空間。": ["你的 problem 和 solution 已有清晰联系，也留下了值得继续探索的空间。", "Your problem and solution are clearly connected, with room for further exploration."],
    "誰最需要這個方案？他們何時會使用？如果只能證明一項成效，你最希望是哪一項？": ["谁最需要这个方案？他们会在何时使用？如果只能证明一项成效，你最希望是哪一项？", "Who needs this solution most? When would they use it? If you could prove only one outcome, what would it be?"],
    "這一版回答了更多「誰」和「如何」。你的成效要用什麼方式證明，才最有說服力？": ["这一版回答了更多“谁”和“如何”。用什么方式证明成效才最有说服力？", "This version answers more of the who and how. What evidence would make your impact most convincing?"],
    "提交一段最多 500 字的 idea，查看總分和 Feedback。你可以選擇修改一次或保留原版；達到 75 分後可向現場工作人員領獎。": ["提交一段最多 500 字的 idea，查看总分和 Feedback。你可以选择修改一次或保留原版；达到 75 分后可向现场工作人员领奖。", "Submit an idea of up to 500 words and see your score and Feedback. You may revise once or keep Version 0; score 75 or above to claim a prize from staff."],
    "查看分數與 Feedback": ["查看分数与 Feedback", "Review score and Feedback"],
    "系統使用統一標準評分，並按隨機分組顯示相應的文字 Feedback。": ["系统使用统一标准评分，并按随机分组显示相应的文字 Feedback。", "The system uses one scoring standard, then shows text Feedback based on random assignment."],
    "你可以修改並提交 Version 1，也可以保留 Version 0。": ["你可以修改并提交 Version 1，也可以保留 Version 0。", "You can revise and submit Version 1, or keep Version 0."],
    "請告訴我們一些基本資料": ["请告诉我们一些基本信息", "Tell us a little about yourself"],
    "不需要姓名或電郵。這些資料只用於研究分析，不影響隨機分組或獎品資格。": ["不需要姓名或邮箱。这些信息只用于研究分析，不影响随机分组或奖品资格。", "No name or email is needed. These details are used only for research and do not affect random assignment or prize eligibility."],
    "開始前，請回答兩個簡短問題": ["开始前，请回答两个简短问题", "Before you begin, answer two short questions"],
    "不需要姓名、年齡或職業。這些資料只用於研究分析，不影響隨機分組或獎品資格。": ["不需要姓名、年龄或职业。这些信息只用于研究分析，不影响随机分组或奖品资格。", "No name, age or occupation is needed. These details are used only for research and do not affect random assignment or prize eligibility."],
    "你如何評價自己目前的 coding 水平？": ["你如何评价自己目前的 coding 水平？", "How would you rate your current coding level?"],
    "1 · 完全不會": ["1 · 完全不会", "1 · No coding experience"],
    "2 · 初學者": ["2 · 初学者", "2 · Beginner"],
    "3 · 有基礎": ["3 · 有基础", "3 · Basic"],
    "4 · 熟練": ["4 · 熟练", "4 · Proficient"],
    "5 · 非常精通": ["5 · 非常精通", "5 · Highly proficient"],
    "是否首次參加": ["是否首次参加", "First participation"],
    "年齡組別": ["年龄组别", "Age group"],
    "15 歲或以下": ["15 岁或以下", "15 or younger"], "16–18 歲": ["16–18 岁", "16–18"], "19–24 歲": ["19–24 岁", "19–24"], "25–34 歲": ["25–34 岁", "25–34"], "35–44 歲": ["35–44 岁", "35–44"], "45 歲或以上": ["45 岁或以上", "45 or older"],
    "你是否有創業或創新項目經驗？": ["你是否有创业或创新项目经验？", "Do you have entrepreneurship or innovation-project experience?"],
    "沒有": ["没有", "None"], "有一些": ["有一些", "Some"], "有較多經驗": ["有较多经验", "Extensive"],
    "你平時使用生成式 AI 的頻率？": ["你平时使用生成式 AI 的频率？", "How often do you use generative AI?"],
    "這是你第一次參加本次 Pitch Challenge 嗎？": ["这是你第一次参加本次 Pitch Challenge 吗？", "Is this your first time participating in this Pitch Challenge?"],
    "此答案只用於識別可能的重複參與，不影響隨機分組、體驗流程或獎品資格。": ["此答案只用于识别可能的重复参与，不影响随机分组、体验流程或奖品资格。", "This answer is used only to identify possible repeat participation. It will not affect random assignment, the experience, or prize eligibility."],
    "是，這是第一次": ["是，这是第一次", "Yes, this is my first time"],
    "否，我之前參加過": ["否，我之前参加过", "No, I have participated before"],
    "不確定": ["不确定", "I'm not sure"],
    "從不": ["从不", "Never"], "偶爾": ["偶尔", "Occasionally"], "每月數次": ["每月数次", "A few times a month"], "每週數次": ["每周数次", "A few times a week"], "幾乎每天": ["几乎每天", "Almost every day"],
    "最終版本": ["最终版本", "Final version"], "Version 0 · 初稿": ["Version 0 · 初稿", "Version 0 · First draft"],
    "New idea · Version 1": ["New idea · Version 1", "New idea · Version 1"],
    "修改你的 idea": ["修改你的 idea", "Revise your idea"],
    "提交一個全新的 idea": ["提交一个全新的 idea", "Submit a new idea"],
    "第一版已預先填入。如要提交全新的 idea，請直接替換原有內容，然後提交最終版本。": ["第一版已预先填入。如要提交全新的 idea，请直接替换原有内容，然后提交最终版本。", "Version 0 is prefilled. To submit a new idea, replace the existing text and then submit your final version."],
    "第一版已預先填入。根據你剛才看到的 Feedback 修改，然後提交最終版本。": ["第一版已预先填入。根据你刚才看到的 Feedback 修改，然后提交最终版本。", "Version 0 is prefilled. Revise it using the Feedback you just saw, then submit your final version."],
    "想像你擁有充足的資源，並可以用一年時間創業。你最想創辦什麼？描述你注意到的問題和可能的解決方案，最多 500 字。": ["想象你拥有充足的资源，并可以用一年时间创业。你最想创办什么？描述你注意到的问题和可能的解决方案，最多 500 字。", "Imagine you have abundant resources and one year to build a venture. What would you most like to create? Describe a problem you have noticed and a possible solution in no more than 500 words."],
    "Coding 水平": ["Coding 水平", "Coding level"],
    "創業經驗": ["创业经验", "Venture experience"],
    "0 / 500 字": ["0 / 500 字", "0 / 500 words"],
    "提交最終版本": ["提交最终版本", "Submit final version"], "提交 Version 0": ["提交 Version 0", "Submit Version 0"],
    "正在整理結果…": ["正在整理结果…", "Preparing your result…"],
    "目前分數": ["目前分数", "Current score"], "你的目前分數": ["你的目前分数", "Your current score"],
    "獎品門檻：75/100": ["奖品门槛：75/100", "Prize threshold: 75/100"],
    "你可以保留目前的 idea，或在查看 Feedback 後修改一次。": ["你可以保留目前的 idea，或在查看 Feedback 后修改一次。", "You may keep your current idea or revise it once after seeing the Feedback."],
    "🎁 已達到獎品門檻": ["🎁 已达到奖品门槛", "🎁 Prize threshold reached"],
    "請向現場工作人員展示此頁領取獎品。": ["请向现场工作人员展示此页领取奖品。", "Show this page to event staff to claim your prize."],
    "繼續完善你的 idea": ["继续完善你的 idea", "Keep developing your idea"],
    "獎品門檻為 75/100。": ["奖品门槛为 75/100。", "The prize threshold is 75/100."],
    "問卷完成後顯示": ["问卷完成后显示", "Shown after the survey"],
    "第二輪結果暫時無法讀取，請再試一次。": ["第二轮结果暂时无法读取，请再试一次。", "The Round 2 result is temporarily unavailable. Please try again."],
    "此訊息只根據目前總分計算。": ["此信息只根据目前总分计算。", "This message is calculated only from your current score."],
    "你對目前的分數有多滿意？": ["你对目前的分数有多满意？", "How satisfied are you with your current score?"],
    "完全不滿意": ["完全不满意", "Not at all satisfied"], "非常滿意": ["非常满意", "Very satisfied"],
    "在查看詳細 Feedback 前，你有多大可能修改 idea？": ["在查看详细 Feedback 前，你有多大可能修改 idea？", "Before seeing detailed Feedback, how likely are you to revise your idea?"],
    "非常不可能": ["非常不可能", "Very unlikely"], "非常可能": ["非常可能", "Very likely"],
    "繼續查看 Feedback": ["继续查看 Feedback", "Continue to Feedback"],
    "需要思考的問題": ["需要思考的问题", "Questions to consider"], "需要加強的部分": ["需要加强的部分", "Areas to strengthen"],
    "我們理解到的內容": ["我们理解到的内容", "What we understood"],
    "修改我的 idea": ["修改我的 idea", "Revise my idea"], "保留目前版本": ["保留目前版本", "Keep my current version"],
    "完成問卷": ["完成问卷", "Completion survey"], "最後幾個問題": ["最后几个问题", "A few final questions"],
    "請根據剛才的體驗作答。1 = 非常不同意，7 = 非常同意。": ["请根据刚才的体验作答。1 = 非常不同意，7 = 非常同意。", "Please answer based on the experience. 1 = Strongly disagree; 7 = Strongly agree."],
    "Feedback perception 問卷": ["Feedback perception 问卷", "Feedback perception survey"],
    "請評價你收到的 Feedback": ["请评价你收到的 Feedback", "Please rate the feedback you received"],
    "請評價你在第一輪後收到的書面 AI Feedback，而不是你的數字分數。": ["请评价你在第一轮后收到的书面 AI Feedback，而不是你的数字分数。", "Please rate the written AI feedback you received after Round 1, rather than your numerical score."],
    "1 至 5 分選項說明": ["1 至 5 分选项说明", "Response options from 1 to 5"],
    "這些 Feedback 對我有幫助。": ["这些 Feedback 对我有帮助。", "The feedback was useful."],
    "這些 Feedback 是公平的。": ["这些 Feedback 是公平的。", "The feedback was fair."],
    "我接受這些 Feedback。": ["我接受这些 Feedback。", "I accept this feedback."],
    "我願意進一步改進我的 idea。": ["我愿意进一步改进我的 idea。", "I am willing to improve my idea further."],
    "我理解了 Feedback 的主要內容。": ["我理解了 Feedback 的主要内容。", "I understood the main points of the feedback."],
    "不同意": ["不同意", "Disagree"],
    "既不同意也不反對": ["既不同意也不反对", "Neither agree nor disagree"],
    "同意": ["同意", "Agree"],
    "請回答此問題以繼續。": ["请回答此问题以继续。", "Please answer this question to continue."],
    "繼續": ["继续", "Continue"],
    "問卷儲存等候時間過長，請再試一次。": ["问卷保存等待时间过长，请再试一次。", "Saving the survey took too long. Please try again."],
    "最終的 idea 仍然像是我自己的想法。": ["最终的 idea 仍然像是我自己的想法。", "The final idea still feels like my own."],
    "我可以自主決定如何回應 Feedback。": ["我可以自主决定如何回应 Feedback。", "I could decide for myself how to respond to the Feedback."],
    "我有信心繼續發展這個 idea。": ["我有信心继续发展这个 idea。", "I feel confident continuing to develop this idea."],
    "這些 Feedback 讓我感到受到否定或威脅。": ["这些 Feedback 让我感到受到否定或威胁。", "The Feedback made me feel criticized or threatened."],
    "我清楚知道下一步可以做什麼。": ["我清楚知道下一步可以做什么。", "I know clearly what I could do next."],
    "我打算測試這個 idea 的關鍵假設。": ["我打算测试这个 idea 的关键假设。", "I intend to test a key assumption of this idea."],
    "非常不同意": ["非常不同意", "Strongly disagree"], "非常同意": ["非常同意", "Strongly agree"], "完成體驗": ["完成体验", "Complete experience"],
    "體驗已完成！": ["体验已完成！", "Experience complete!"],
    "你提交的 idea": ["你提交的 idea", "Your submitted idea"],
    "Version 1 · 全新 idea": ["Version 1 · 全新 idea", "Version 1 · New idea"],
    "Version 1 · 修改版": ["Version 1 · 修改版", "Version 1 · Revised idea"],
    "你保留了 Version 0；它已儲存為最終版本。": ["你保留了 Version 0；它已保存为最终版本。", "You kept Version 0; it has been saved as your final version."],
    "你的 Version 0 和 Version 1 已經以匿名編號配對記錄。": ["你的 Version 0 和 Version 1 已通过匿名编号配对记录。", "Your Version 0 and Version 1 have been matched using your anonymous code."],
    "最終分數": ["最终分数", "Final score"], "最終版本：Version 0": ["最终版本：Version 0", "Final version: Version 0"],
    "已保留 Version 0": ["已保留 Version 0", "Kept Version 0"], "已提交 Version 1": ["已提交 Version 1", "Submitted Version 1"], "等待修改決定": ["等待修改决定", "Awaiting revision decision"],
    "Round 1 結果": ["Round 1 结果", "Round 1 result"], "Round 1 分數": ["Round 1 分数", "Round 1 score"],
    "你想根據 Feedback 修改你的 idea 嗎？": ["你想根据 Feedback 修改你的 idea 吗？", "Would you like to revise your idea based on the Feedback?"],
    "接下來，你想如何繼續？": ["接下来，你想如何继续？", "What would you like to do next?"],
    "你可以根據 Feedback 改進目前的 idea，也可以從頭提交一個全新的 idea。": ["你可以根据 Feedback 改进目前的 idea，也可以从头提交一个全新的 idea。", "You can improve your current idea using the Feedback or submit a completely new idea."],
    "修改目前的 idea": ["修改目前的 idea", "Revise my current idea"],
    "帶入第一版內容，在原有基礎上修改。": ["带入第一版内容，在原有基础上修改。", "Start with Version 0 and revise it."],
    "提交全新的 idea": ["提交全新的 idea", "Submit a new idea"],
    "第一版會先帶入，你可以全部替換成另一個想法。": ["第一版会先带入，你可以全部替换成另一个想法。", "Version 0 will be prefilled, and you can replace all of it with a different idea."],
    "保留目前的 idea": ["保留目前的 idea", "Keep my current idea"],
    "不提交第二版，以目前版本完成挑戰。": ["不提交第二版，以目前版本完成挑战。", "Do not submit Version 1; finish with the current version."],
    "Round 2 結果": ["Round 2 结果", "Round 2 result"], "你的最終分數": ["你的最终分数", "Your final score"], "Round 2 分數": ["Round 2 分数", "Round 2 score"],
    "與 Round 1 idea 相比": ["与 Round 1 idea 相比", "Compared with the Round 1 idea"],
    "相較 Round 1": ["相比 Round 1", "Compared with Round 1"],
    "修改後 idea 的 Feedback": ["修改后 idea 的 Feedback", "Feedback on your revised idea"],
    "全新 idea 的 Feedback": ["全新 idea 的 Feedback", "Feedback on your new idea"],
    "你的 Version 0 和全新 idea 已經以匿名編號配對記錄。": ["你的 Version 0 和全新 idea 已通过匿名编号配对记录。", "Your Version 0 and new idea have been matched using your anonymous code."],
    "已提交全新 idea": ["已提交全新 idea", "Submitted a new idea"],
    "電郵地址": ["邮箱地址", "Email address"],
    "接收未來活動資訊": ["接收未来活动资讯", "Receive future event updates"],
    "填寫電郵並點擊下方按鈕，即表示你同意 HKU I-School 使用該電郵向你傳送未來活動和項目資訊。你可以不填寫，且不會影響本次體驗。": ["填写邮箱并点击下方按钮，即表示你同意 HKU I-School 使用该邮箱向你发送未来活动和项目信息。你可以不填写，且不会影响本次体验。", "By entering your email and selecting the button below, you agree that HKU I-School may use it to send you future event and project updates. Providing an email is optional and does not affect this experience."],
    "儲存電郵並接收未來活動資訊": ["保存邮箱并接收未来活动资讯", "Save email and receive future updates"],
    "正在儲存…": ["正在保存…", "Saving…"],
    "已儲存": ["已保存", "Saved"],
    "電郵已儲存，謝謝你！": ["邮箱已保存，谢谢你！", "Your email has been saved. Thank you!"],
    "電郵儲存等候時間過長，請稍後再試。": ["邮箱保存等待时间过长，请稍后再试。", "Saving the email took too long. Please try again later."],
    "未能儲存，請稍後再試。": ["保存失败，请稍后再试。", "Unable to save. Please try again later."],
  };

  const column = language === "zh-Hans" ? 0 : 1;
  function t(source) {
    if (language === "zh-Hant") return source;
    return translations[source]?.[column] || source;
  }

  function translateDynamic(value) {
    if (language === "zh-Hant") return value;
    if (/^\d+ 字$/.test(value)) return language === "en" ? value.replace(" 字", " words") : value;
    if (/^\d+ \/ (200|250|500) 字$/.test(value)) return language === "en" ? value.replace(" 字", " words") : value;
    if (/^共 \d+ 字$/.test(value)) return language === "en" ? value.replace("共 ", "Total: ").replace(" 字", " words") : value;
    if (/^提交第 \d+ 輪$/.test(value)) {
      const n = value.match(/\d+/)[0];
      return language === "en" ? `Submit Round ${n}` : `提交第 ${n} 轮`;
    }
    if (/^第 \d+ 輪$/.test(value)) {
      const n = value.match(/\d+/)[0];
      return language === "en" ? `Round ${n}` : `第 ${n} 轮`;
    }
    if (/^\d+ 分：$/.test(value)) return language === "en" ? value.replace(" 分：", " points: ") : value.replace("分", "分");
    if (/^[+-]?\d+ 分$/.test(value)) return language === "en" ? value.replace(" 分", " points") : value;
    if (/^\d+ 份 idea$/.test(value)) return language === "en" ? value.replace(" 份 idea", " ideas") : value;
    if (/^你 · /.test(value)) return language === "en" ? value.replace("你 · ", "You · ") : value;
    if (/^距離獎品還差 \d+ 分$/.test(value)) {
      const n = value.match(/\d+/)[0];
      return language === "en" ? `${n} points away from a prize` : `距离奖品还差 ${n} 分`;
    }
    if (/^錄音中 \d{2}:\d{2} · 完成後請點擊停止$/.test(value)) {
      const duration = value.match(/\d{2}:\d{2}/)[0];
      return language === "en" ? `Recording ${duration} · Tap stop when finished` : value.replace("錄音中", "录音中").replace("完成後請點擊停止", "完成后请点击停止");
    }
    if (/^正在轉成文字… \d+%$/.test(value)) {
      const percent = value.match(/\d+%/)[0];
      return language === "en" ? `Transcribing… ${percent}` : value.replace("正在轉成文字", "正在转成文字");
    }
    if (/^正在即時轉寫 \d{2}:\d{2} · 說出的文字會顯示在輸入框$/.test(value)) {
      const duration = value.match(/\d{2}:\d{2}/)[0];
      return language === "en" ? `Live transcription ${duration} · Your speech appears in the text box` : value.replace("正在即時轉寫", "正在实时转写").replace("說出的文字會顯示在輸入框", "说出的文字会显示在输入框");
    }
    return t(value);
  }

  function translateNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const original = node.nodeValue;
      const trimmed = original.trim();
      if (!trimmed) return;
      const translated = translateDynamic(trimmed);
      if (translated !== trimmed) node.nodeValue = original.replace(trimmed, translated);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    ["placeholder", "aria-label", "title"].forEach((attr) => {
      if (node.hasAttribute(attr)) node.setAttribute(attr, t(node.getAttribute(attr)));
    });
    [...node.childNodes].forEach(translateNode);
  }

  const observer = new MutationObserver((mutations) => {
    observer.disconnect();
    mutations.forEach((mutation) => {
      if (mutation.type === "characterData") translateNode(mutation.target);
      mutation.addedNodes.forEach(translateNode);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  document.addEventListener("DOMContentLoaded", () => {
    translateNode(document.body);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  window.pitchI18n = { language, t };
})();
