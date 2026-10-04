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
    "Feedback 將使用你選擇的語言": ["Feedback 将使用你选择的语言", "Feedback will use your selected language"],
    "開始後不能更改語言": ["开始后不能更改语言", "Language cannot be changed after you start"],
    "瀏覽 I-School 官網": ["浏览 I-School 官网", "Visit the I-School website"],
    "你的 idea，": ["你的 idea，", "Your idea deserves"],
    "值得被": ["值得被", "to become "],
    "實現": ["实现", "real"],
    "很多 I-School 新生帶著自己的 startup idea 和 project 走進校園。我們希望陪你在四年中把模糊的靈感，逐步變成能創造真實影響的方案。": ["许多 I-School 新生带着自己的 startup idea 和 project 走进校园。我们希望陪你在四年中把模糊的灵感，逐步变成能创造真实影响的方案。", "Many I-School freshmen arrive with startup ideas and projects of their own. Over four years, we hope to help you turn an early spark into something that creates real impact."],
    "讓別人看見你的想法": ["让别人看见你的想法", "Make your idea visible"],
    "Pitch 幫助你說清楚：真正的問題是什麼、你的方案為何值得嘗試。": ["Pitch 帮助你说清楚：真正的问题是什么、你的方案为何值得尝试。", "A pitch helps you explain the real problem and why your solution deserves to be tried."],
    "從 idea 到 impact": ["从 idea 到 impact", "From idea to impact"],
    "透過跨學科、項目制和動手實踐，在四年中持續 ideate、refine、prototype 和 pitch。": ["通过跨学科、项目制和动手实践，在四年中持续 ideate、refine、prototype 和 pitch。", "Through interdisciplinary, project-based, hands-on learning, keep ideating, refining, prototyping and pitching across four years."],
    "挑戰 75 分，贏取獎品": ["挑战 75 分，赢取奖品", "Score 75 to win a prize"],
    "Instructions · 參與說明": ["Instructions · 参与说明", "Instructions"],
    "開始前，先了解這個體驗。": ["开始前，先了解这个体验。", "Before you begin, learn how it works."],
    "我們設計這個 Pitch Challenge，幫助你把一個初步想法說清楚、取得 Feedback，並嘗試把它改得更有說服力。": ["我们设计这个 Pitch Challenge，帮助你把一个初步想法说清楚、获得 Feedback，并尝试让它更有说服力。", "We designed this Pitch Challenge to help you articulate an early idea, receive feedback and make it more convincing."],
    "提交最多 250 字的 Pitch，取得 Feedback，再用第二次機會提升分數。達到 75 分後，向現場工作人員展示結果即可領獎。": ["提交最多 250 字的 Pitch，获得 Feedback，再用第二次机会提高分数。达到 75 分后，向现场工作人员展示结果即可领奖。", "Submit a Pitch of up to 250 words, receive Feedback, and use a second attempt to improve. Score 75 or above and show your result to staff to claim a prize."],
    "How to participate": ["如何参与", "How to participate"],
    "寫出 Pitch": ["写出 Pitch", "Write your Pitch"],
    "先 identify 一個真實問題，再說明你的 solution。": ["先 identify 一个真实问题，再说明你的 solution。", "First identify a real problem, then explain your solution."],
    "查看 Feedback": ["查看 Feedback", "Review your Feedback"],
    "取得總分、Strength 和 Suggestions。": ["获得总分、Strength 和 Suggestions。", "Receive an overall score, Strength and Suggestions."],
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
    "我同意我的匿名回答被用於教學及研究分析，並了解可隨時停止參與。": ["我同意将我的匿名回答用于教学和研究分析，并了解我可以随时停止参与。", "I agree that my anonymous responses may be used for teaching and research, and understand that I may stop at any time."],
    "不需註冊。我們會建立匿名編號，將你的兩次提交配對。": ["无需注册。我们会创建匿名编号，将你的两次提交配对。", "No registration required. We will create an anonymous code to match your two submissions."],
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
    "已為你保留初稿。根據回饋，修改最重要的地方。": ["已为你保留初稿。根据反馈，修改最重要的地方。", "Your first draft is ready. Use the feedback to improve what matters most."],
    "用簡單直接的方式，說清楚你看見的問題和解法。": ["用简单直接的方式，说清楚你发现的问题和解决方案。", "Explain the problem you see and your solution in a simple, direct way."],
    "試著想像：誰正在面對這個問題？為什麼現有方法還不夠好？": ["试着想象：谁正在面对这个问题？为什么现有方法还不够好？", "Consider: Who faces this problem, and why are current solutions not good enough?"],
    "先 identify 一個真實問題：誰受影響、為什麼值得解決；再寫出你的 solution、如何運作，以及會帶來什麼改變。": ["先 identify 一个真实问题：谁受影响、为什么值得解决；再写出你的 solution、如何运作，以及会带来什么改变。", "First identify a real problem: who it affects and why it matters. Then explain your solution, how it works and what it will change."],
    "最多 250 字": ["最多 250 字", "Up to 250 words"],
    "例：校園活動很多，但同學很難及時找到真正感興趣的活動。我想建立一個根據興趣推薦活動、並在截止前提醒的校園平台……": ["例：校园活动很多，但同学很难及时找到真正感兴趣的活动。我想创建一个根据兴趣推荐活动、并在截止前提醒的校园平台……", "Example: There are many campus events, but students struggle to find relevant ones in time. I want to build a platform that recommends events by interest and sends timely reminders…"],
    "先說問題，再說 solution": ["先说问题，再说 solution", "Start with the problem, then explain your solution"],
    "字數上限：250": ["字数上限：250", "Maximum length: 250 words"],
    "內容清楚比用滿字數更重要": ["内容清楚比用满字数更重要", "Clarity matters more than using every word"],
    "發生了什麼問題？": ["发生了什么问题？", "What is the problem?"],
    "例：校園活動很多，但同學很難及時找到真正感興趣的活動……": ["例：校园活动很多，但同学很难及时找到真正感兴趣的活动……", "Example: There are many campus events, but students struggle to find the ones that interest them in time…"],
    "具體描述對象和情境": ["具体描述对象和情境", "Describe the audience and context"],
    "你會如何解決？": ["你会如何解决？", "How will you solve it?"],
    "例：建立一個根據興趣推薦活動、並在截止前提醒的校園平台……": ["例：创建一个根据兴趣推荐活动、并在截止前提醒的校园平台……", "Example: Build a campus platform that recommends events by interest and sends timely reminders…"],
    "說明做法和帶來的改變": ["说明做法和带来的改变", "Explain the approach and impact"],
    "正在整理 Feedback…": ["正在整理 Feedback…", "Preparing your Feedback…"],
    "我們正在閱讀你的 Pitch，並準備簡潔、可行動的 Feedback。": ["我们正在阅读你的 Pitch，并准备简洁、可执行的 Feedback。", "We are reading your Pitch and preparing concise, actionable Feedback."],
    "第二輪結果": ["第二轮结果", "Round 2 results"],
    "第一輪回饋": ["第一轮反馈", "Round 1 feedback"],
    "很有說服力": ["很有说服力", "Highly convincing"],
    "方向清楚": ["方向清晰", "Clear direction"],
    "好開始": ["好的开始", "A good start"],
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
    "看看高分 pitch": ["看看高分 pitch", "Explore top pitches"],
    "排行榜使用匿名編號。點擊一個 pitch 查看完整內容。": ["排行榜使用匿名编号。点击一个 pitch 查看完整内容。", "The leaderboard uses anonymous codes. Tap a pitch to view it in full."],
    "正在載入即時排行榜…": ["正在加载实时排行榜…", "Loading live leaderboard…"],
    "成為第一位上榜者！": ["成为第一位上榜者！", "Be the first on the leaderboard!"],
    "即時排行榜暫時無法更新": ["实时排行榜暂时无法更新", "The live leaderboard is temporarily unavailable"],
    "教育與校園": ["教育与校园", "Education & campus"],
    "環境與永續": ["环境与可持续发展", "Environment & sustainability"],
    "健康與生活": ["健康与生活", "Health & wellbeing"],
    "社區與共融": ["社区与共融", "Community & inclusion"],
    "創新服務": ["创新服务", "Innovative service"],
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
  };

  const column = language === "zh-Hans" ? 0 : 1;
  function t(source) {
    if (language === "zh-Hant") return source;
    return translations[source]?.[column] || source;
  }

  function translateDynamic(value) {
    if (language === "zh-Hant") return value;
    if (/^\d+ 字$/.test(value)) return language === "en" ? value.replace(" 字", " words") : value;
    if (/^\d+ \/ 250 字$/.test(value)) return language === "en" ? value.replace(" 字", " words") : value;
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
