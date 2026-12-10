# Миграция демо-плана N5 (naminori-plans-demo) в формат конструктора Naminori.
# Запуск:  py migrate_n5.py   →  plans/n5-jlpt.json

import base64, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
DEMO = os.path.join(HERE, "..", "naminori-plans-demo")
OUT = os.path.join(HERE, "plans", "n5-jlpt.json")

NM = "https://naminori.fun"
CURE = "https://kellenok.github.io/cure-script/ru"
TAE = "https://vandal.sdf-eu.org/JapaneseGuide"

# slug: [форма, значение]
G = {
 "desu":["です","вежливая связка «есть / является»"],
 "wa-topic":["は","показатель темы («что касается…»)"],
 "mo-inclusion":["も","тоже, также"],
 "ja-arimasen":["じゃありません","не является (отрицание связки)"],
 "ka-question":["か","вопросительная частица"],
 "ne-yo":["ね・よ","правда же? / вот увидите (концевые частицы)"],
 "kore-sore-are":["これ・それ・あれ","это (у меня) / это (у вас) / то"],
 "kono-sono-ano":["この・その・あの","этот / тот (перед существительным)"],
 "koko-soko-asoko":["ここ・そこ・あそこ","здесь / там / вон там"],
 "no-possessive":["の","принадлежность, связь двух существительных"],
 "ga-subject":["が","показатель субъекта"],
 "o-object":["を","показатель прямого дополнения"],
 "ni-time":["に（время）","точка во времени («в 7 часов»)"],
 "ni-direction":["に（направление）","куда / кому"],
 "e-direction":["へ","направление движения"],
 "de-place":["で（место）","место действия"],
 "de-means":["で（средство）","инструмент, способ («на поезде, ручкой»)"],
 "kara-made":["から・まで","от… до… (место и время)"],
 "masu":["〜ます","вежливое настоящее-будущее"],
 "masen":["〜ません","вежливое отрицание"],
 "mashita":["〜ました","вежливое прошедшее"],
 "masen-deshita":["〜ませんでした","вежливое отрицание в прошедшем"],
 "mashou":["〜ましょう","давайте сделаем"],
 "masen-ka":["〜ませんか","не хотите ли… (приглашение)"],
 "to-and":["と（перечисление）","и (полный список); вместе с"],
 "ya-etc":["や","и… и так далее (неполный список)"],
 "arimasu-imasu":["あります・います","есть, находится (неодуш. / одуш.)"],
 "position-words":["上・下・中・前・隣","где именно: на, под, в, перед, за, рядом"],
 "i-adjectives":["い-прилагательные","предикативные прилагательные на -い"],
 "na-adjectives":["な-прилагательные","именные прилагательные"],
 "ku-nai":["〜くない","отрицание и-прилагательных"],
 "katta":["〜かった","прошедшее время и-прилагательных"],
 "ku-nakatta":["〜くなかった","отрицание и-прилагательных в прошедшем"],
 "ga-suki":["が好き","нравится"],
 "ga-jouzu-heta":["が上手・が下手","хорошо / плохо получается"],
 "tai":["〜たい","хотеть что-то сделать"],
 "ga-hoshii":["がほしい","хотеть (вещь)"],
 "te-form":["て-форма","соединительная форма глагола"],
 "te-kudasai":["〜てください","сделайте, пожалуйста (просьба)"],
 "te-imasu":["〜ています","длящееся действие или состояние"],
 "temo-ii":["〜てもいい","можно (разрешение)"],
 "te-wa-ikemasen":["〜てはいけません","нельзя (запрет)"],
 "naide-kudasai":["〜ないでください","не делайте, пожалуйста"],
 "mae-ni":["〜前に","перед тем как"],
 "te-kara":["〜てから","сначала…, а потом…; с тех пор как"],
 "ta-koto-ga-aru":["〜たことがある","доводилось (опыт)"],
 "tari-tari":["〜たり〜たりする","то…, то…; в том числе"],
 "ku-naru-ni-naru":["〜くなる・〜になる","становиться"],
 "deshou":["でしょう","наверное; не так ли?"],
 "n-desu":["んです","дело в том, что… (объяснение)"],
 "kara-reason":["から（причина）","потому что"],
 "demo":["でも","но, однако (в начале предложения)"],
 "soshite":["そして","и, затем"],
 "dakara":["だから","поэтому"],
 "yori":["より・のほうが","чем; … лучше/больше (сравнение)"],
 "ichiban":["（の中で）一番","самый (превосходная степень)"],
 "hou-ga-ii":["〜たほうがいい","лучше бы (совет)"],
 "counters":["〜つ・〜人・〜枚…","счётные суффиксы"],
 "kurai-goro":["ぐらい・ごろ","примерно (количество / время)"],
 "dake":["だけ","только"],
 "mada":["まだ","ещё; всё ещё (не)"],
 "mou":["もう","уже; больше (не)"],
 "issho-ni":["一緒に","вместе"],
 "amari-nai":["あまり〜ない","не очень, не особо"],
 "ageru-kureru-morau":["あげる・くれる・もらう","давать / давать мне / получать"],
 "o-movement":["を（движение）","откуда уходят и по чему движутся"],
 "de-cause":["で（причина）","из-за чего-то (причина одним словом)"],
 "nado":["など","и так далее, и тому подобное"],
 "mashou-ka":["〜ましょうか","давайте я…? / давайте вместе…?"],
 "sugiru":["〜すぎる","слишком"],
 "koto-ga-dekiru":["ことができる","уметь, мочь"],
 "toki":["とき","когда…"],
 "ato-de":["〜あとで","после того как"],
 "nagara":["〜ながら","делая одновременно"],
 "node":["ので","так как (мягкая причина)"],
 "kedo":["けど","но; хотя (внутри предложения)"],
 "plain-form":["простая форма","разговорный стиль без です・ます"],
 "nai-form":["ない-форма","простое отрицание глагола"],
 "ta-form":["た-форма","простое прошедшее глагола"],
 "shika-nai":["しか〜ない","всего лишь, только (с отрицанием)"],
 "zenzen-nai":["ぜんぜん〜ない","совсем не"],
 "mada-te-imasen":["まだ〜ていません","ещё не сделал"],
 "dareka-nanika":["誰か・何か・どこか","кто-то, что-то, где-то"],
 "daremo-nanimo":["誰も・何も＋отрицание","никто, ничего"],
 "nakereba-naranai":["〜なければならない","обязан, нужно"],
 "ni-suru":["〜にする（выбор）","остановиться на… («я буду кофе»)"],
 "kata":["〜方","способ («как делать»)"],
 "tsumori":["つもり","намереваюсь"],
 "to-iu-quote":["と言う（цитата）","сказал, что…"],
 "relative-clauses":["придаточные определения","простая форма + существительное («человек, который…»)"],
 "no-nominalization":["の（номинализация）","превращает глагол в существительное"],
}

# номер урока → [slug, название]
CD = {
 "1":["1-the-basic-types-of-sentences","Основные типы предложений"],
 "2":["2-the-invisible-carriage-and-the-%E3%82%92-particle","Невидимый вагон и частица を"],
 "3":["3-the-%E3%81%AF-particle","Частица は"],
 "4":["4-japanese-verb-tenses","Японские глагольные времена"],
 "5":["5-verb-groups-and-the-%E3%81%A6-form","Группы глаголов и て-форма"],
 "6":["6-adjectives","Прилагательные"],
 "7":["7-negative-forms-and-adjectives-in-past-tense","Отрицания и прошедшее время"],
 "7.5":["7-5-conjugation","Спряжение"],
 "8":["8-the-%E3%81%AB-and-%E3%81%B8-particles","Частицы に и へ"],
 "8b":["8b-particles-explained","Объяснение частиц"],
 "9":["9-the-subject-of-the-japanese-sentence-expressing-desire-%E3%81%BB%E3%81%97%E3%81%84%E3%81%9F%E3%81%84%E3%81%9F%E3%81%8C%E3%82%8B","Подлежащее и выражение желания: ほしい, たい"],
 "10":["10-helper-verbs-the-potential-helper-verb","Вспомогательные глаголы и потенциал"],
 "11":["11-compound-sentences-%E3%81%8F%E3%82%8C%E3%82%8B-%E3%81%82%E3%81%92%E3%82%8B-and-more-uses-of-the-%E3%81%A6-form","Сложные предложения, くれる, あげる"],
 "17":["17-polite-japanese-and-the-volitional","Вежливый японский и волитив"],
 "20":["20-directionals-%E3%81%9D%E3%82%8C-%E3%81%9D%E3%81%AE-%E3%81%9D%E3%82%93%E3%81%AA-%E3%81%9D%E3%81%86-etc","Указательные слова: それ・その・そんな・そう"],
 "21":["21-%E3%81%A6%E3%81%82%E3%82%8B-%E3%81%A6%E3%81%84%E3%82%8B-%E3%81%A6%E3%81%8A%E3%81%8F","てある/ている & ておく"],
 "23":["23-%E3%81%A0%E3%81%A3%E3%81%A6-%E3%81%A0%E3%81%8B%E3%82%89-%E3%81%9D%E3%82%8C%E3%81%8B%E3%82%89","だって + だから & それから"],
 "33":["33-limiting-terms-%E3%81%A0%E3%81%91-%E3%81%97%E3%81%8B-%E3%81%B0%E3%81%8B%E3%82%8A-%E3%81%AE%E3%81%BF","Ограничительные слова: だけ, しか, ばかり"],
 "35":["35-%E3%82%88%E3%82%8A-%E3%81%AE%E3%81%BB%E3%81%86-%E4%B8%80%E6%96%B9","より, のほう, 一方"],
 "71":["71-japanese-counters-3-simple-rules","Японские счётные слова: 3 правила"],
}

# ключ → [файл, раздел]
TK = {
 "desu-polite":["polite","「です」 — вежливая связка"],
 "copula":["copula","Декларирование равенства （だ・じゃない）"],
 "particles":["particles","Введение в частицы （は、も、が）"],
 "particles2":["particles2","Частицы с глаголами （を、に、へ、で）"],
 "particles3":["particles3","Частицы с существительными （と、や、の）"],
 "no-explain":["particles3","Частица の для объяснений （のです・んです）"],
 "nominalizer":["particles3","の как субстантиватор （номинализация）"],
 "question":["question","Вопросительная частица （か、вопросительные слова）"],
 "adgobi":["adgobi","Наречия и концевые частицы （ね、よ）"],
 "polite":["polite","Вежливая форма （～ます・～ません・～ました・～ませんでした）"],
 "negverb":["negverb","Отрицательные глаголы （ない-форма）"],
 "pastverb":["pastverb","Прошедшее время глаголов （た-форма）"],
 "verbs":["verbs","Основное о глаголах"],
 "adjectives":["adjectives","Прилагательные и их спряжение （い・な・好き）"],
 "subclause":["subclause","Придаточные предложения и порядок слов"],
 "compound":["compound","Сложносочиненные предложения （て-форма、から、ので、けど、たり）"],
 "enduring":["enduring","Другие использования て-формы （～ている、～てある、～ておく）"],
 "potential":["potential","Потенциальная форма и ことができる"],
 "surunaru":["surunaru","する и なる с частицей に （～になる・～にする）"],
 "desire":["desire","Выражение желаний （たい・ほしい・ましょう・ましょうか）"],
 "haveto":["haveto","Долженствование （～てもいい・～てはいけない・～なければならない）"],
 "quotation":["quotation","Цитирование （と、って）"],
 "favor":["favor","Даем и принимаем （あげる・くれる・もらう）"],
 "requests":["requests","Просьбы и приказы （～ください・～ないでください）"],
 "numbers":["numbers","Числительные и счет"],
 "genericnoun":["genericnoun","Субстантиваторы （こと、ところ、もの／～たことがある）"],
 "certainty":["certainty","Степень уверенности （でしょう、かもしれない）"],
 "amount":["amount","Указание количества （だけ、しか、ばかり、すぎる）"],
 "compare":["compare","Сравнения и 方 （より、のほうが、～方、～たほうがいい）"],
 "timeaction2":["timeaction2","Временные ограничения （ながら、ばかり）"],
}

ANIME = {
 "kind": "anime",
 "title": "その着せ替え人形は恋をする · My Dress-Up Darling",
 "url": "https://hianime.ba/watch/my-dress-up-darling-513?ep=9652",
 "subs": "https://jimaku.cc/entry/2022",
}

WEEKS = [
 {"theme":"Ядро предложения: です・は・базовые частицы","vocab":"Знакомство, семья, дом",
  "videos":[{"kind":"youtube","id":"L8q4_kG1X5A","title":"Our Living Room","channel":"にほんごのじかん"}, ANIME],
  "kanji":"一 人 二 十 日 月 入 上 中 万",
  "days":[{"g":["desu","wa-topic","mo-inclusion"],"cd":"1","tk":["desu-polite","particles"]},
          {"g":["ja-arimasen","ka-question","ne-yo"],"tk":["copula","question","adgobi"]},
          {"g":["kore-sore-are","kono-sono-ano"],"cd":"20"},
          {"g":["koko-soko-asoko","no-possessive"],"tk":["particles3"]},
          {"g":["ga-subject","o-object"],"cd":"2","tk":["particles","particles2"]},
          {"review":"Повторение: 12 конструкций недели + 10 кандзи + слова недели"},
          {"review":"Закрепление: 5 фраз о себе и семье вслух","test":"Тест: 10 предложений о себе и семье"}]},
 {"theme":"Место, время и вежливые глаголы","vocab":"Числа, время, еда, покупки",
  "videos":[{"kind":"youtube","id":"1NXDYrCRjnM","title":"Easy Japanese — Shops","channel":"Nihongo-Learning"}, ANIME],
  "kanji":"分 大 三 今 円 女 子 九 八 七",
  "days":[{"g":["ni-time","ni-direction","e-direction"],"cd":"8","tk":["particles2"]},
          {"g":["de-place","de-means","kara-made"],"tk":["particles2"]},
          {"g":["masu","masen"],"cd":"4","tk":["polite"]},
          {"g":["mashita","masen-deshita"],"tk":["polite"]},
          {"g":["mashou","masen-ka","mashou-ka"],"cd":"17","tk":["desire"]},
          {"g":["to-and","ya-etc","nado"],"cd":"8b","tk":["particles3"]},
          {"review":"Повторение: частицы места и времени, ます-формы, числа","test":"Тест: 12 предложений о времени, месте и покупках"}]},
 {"theme":"Существование и прилагательные","vocab":"Описание вещей, комнаты, хобби",
  "videos":[{"kind":"youtube","id":"Joe0XXO6pf4","title":"Seika's Favorite Book","channel":"Natural Japanese (NIJ)"}, ANIME],
  "kanji":"本 下 年 千 出 五 水 土 小 山",
  "days":[{"g":["arimasu-imasu","position-words"]},
          {"g":["i-adjectives","na-adjectives"],"cd":"6","tk":["adjectives"]},
          {"g":["ku-nai","katta"],"cd":"7","tk":["adjectives"]},
          {"g":["ku-nakatta","ga-suki"],"cd":"7.5","tk":["adjectives"]},
          {"g":["ga-jouzu-heta","sugiru"],"tk":["adjectives","amount"]},
          {"review":"Закрепление: опишите комнату или город — 5–7 фраз вслух"},
          {"review":"Все прилагательные недели + кандзи","test":"Тест: 15 предложений с прилагательными и существованием"}]},
 {"theme":"Желания, て-форма и просьбы","vocab":"Хобби, умения, распорядок дня",
  "videos":[{"kind":"youtube","id":"Jh2C7JlWGKU","title":"My Morning Routine","channel":"Nihongo-Learning"}, ANIME],
  "kanji":"生 六 木 気 四 川 何 友 午 行",
  "days":[{"g":["tai","ga-hoshii"],"cd":"9","tk":["desire"]},
          {"g":["te-form"],"cd":"5","tk":["compound"]},
          {"g":["te-kudasai","naide-kudasai"],"cd":"7.5","tk":["requests"]},
          {"g":["te-imasu","temo-ii"],"cd":"21","tk":["enduring","haveto"]},
          {"g":["te-wa-ikemasen","mae-ni","te-kara"],"tk":["haveto"]},
          {"review":"Повторение: て-форма, просьбы и запреты — 5 своих просьб вслух"},
          {"review":"Все конструкции недели + кандзи","test":"Тест: просьбы, запреты и планы на день"}]},
 {"theme":"Опыт, причины и изменения состояния","vocab":"Путешествия, причины, погода",
  "videos":[{"kind":"youtube","id":"c6SF0o9vDbI","title":"Walking to Asakusa","channel":"Nihongo-Learning"}, ANIME],
  "kanji":"火 見 外 先 名 父 白 来 百 天",
  "days":[{"g":["ta-koto-ga-aru","tari-tari"],"tk":["genericnoun","compound"]},
          {"g":["ku-naru-ni-naru"],"tk":["surunaru"]},
          {"g":["deshou","n-desu"],"tk":["certainty","no-explain"]},
          {"g":["kara-reason","node","kedo"],"tk":["compound"]},
          {"g":["demo","soshite","dakara"],"cd":"23"},
          {"review":"Повторение: опыт, причины и изменения — 5 фраз о прошлом"},
          {"review":"Все конструкции недели + кандзи","test":"Тест: 20 предложений с причинами и объяснениями"}]},
 {"theme":"Сравнения, количество и обмен","vocab":"Сравнения, счёт, покупки, подарки",
  "videos":[{"kind":"youtube","id":"qx7BihtQilQ","title":"Japanese School Bag","channel":"にほんごのじかん"}, ANIME],
  "kanji":"母 北 左 右 毎 半 男 国 車 前",
  "days":[{"g":["yori","ichiban","hou-ga-ii"],"cd":"35","tk":["compare"]},
          {"g":["dake","shika-nai"],"cd":"33","tk":["amount"]},
          {"g":["mada","mou","mada-te-imasen"]},
          {"g":["counters","kurai-goro"],"cd":"71","tk":["numbers"]},
          {"g":["ageru-kureru-morau","issho-ni","amari-nai"],"cd":"11","tk":["favor"]},
          {"g":["o-movement","de-cause","zenzen-nai"],"tk":["particles2"]},
          {"review":"Все конструкции недели + кандзи","test":"Тест: сравнения, счёт и обмен"}]},
 {"theme":"Мостик в N4: простая форма и время","vocab":"Повседневные истории, планы, привычки",
  "videos":[dict(ANIME, why="live")],
  "kanji":"金 東 学 後 長 休 時 西 食 書",
  "days":[{"g":["plain-form","nai-form","ta-form"],"tk":["negverb","pastverb"]},
          {"g":["toki","ato-de","koto-ga-dekiru"],"tk":["potential"]},
          {"g":["nagara","tsumori"],"tk":["timeaction2"]},
          {"g":["to-iu-quote","relative-clauses"],"tk":["quotation","subclause"]},
          {"g":["no-nominalization","kata"],"tk":["nominalizer","compare"]},
          {"g":["dareka-nanika","daremo-nanimo"],"tk":["question"],"review":"Повторение: простые формы, время и придаточные"},
          {"review":"Все конструкции недели + кандзи","test":"Тест: 20 предложений в простой форме"}]},
 {"theme":"N4-практика: повторение и финальный экзамен","vocab":"Повторение всех тем + добор слов",
  "videos":[dict(ANIME, why="final")],
  "kanji":"雨 校 高 間 南 話 電 聞 読 語",
  "days":[{"g":["nakereba-naranai","ni-suru"],"tk":["haveto","surunaru"]},
          {"review":"Повторение N5: частицы, ます-формы и прилагательные — пройдите старые тесты на скорость"},
          {"review":"Повторение N5: て-форма, причины и сравнения"},
          {"review":"Чтение: 2–3 коротких текста N5 на сайте, разберите незнакомые слова"},
          {"review":"Говорение: рассказ о себе — 5–7 предложений вслух без подглядывания"},
          {"review":"Разбор ошибок: вернитесь к сложным конструкциям и кандзи"},
          {"final":"Мини-экзамен: 91 конструкция плана (68 N5 + 23 N4) · 80 кандзи · чтение 2–3 коротких текстов · рассказ о себе (5–7 предложений)"}]},
]

def build_week(w, wi):
    materials = []
    for v in w.get("videos", []):
        if v["kind"] == "youtube":
            url = f"https://www.youtube.com/watch?v={v['id']}"
        else:
            url = v["url"]
        materials.append({"kind": "video", "title": v["title"], "url": url,
                          "subs": v.get("subs", ""), "note": ""})
    study_days = len(w["days"]) - 1
    kchars = w["kanji"].split(" ")
    per_day = len(kchars) // study_days
    extra = len(kchars) % study_days
    offset = 0
    days = []
    for di, day in enumerate(w["days"]):
        take = per_day + (1 if di < extra else 0) if di < study_days else 0
        kj = kchars[offset:offset + take]
        offset += take
        tasks = []
        for slug in day.get("g", []):
            form, meaning = G[slug]
            tasks.append({"kind": "grammar", "text": form, "note": meaning,
                          "url": f"{NM}/grammar/{slug}"})
        if day.get("cd"):
            slug, title = CD[day["cd"]]
            tasks.append({"kind": "cd", "text": f"Cure Dolly {day['cd']} · {title}",
                          "url": f"{CURE}/{slug}.html"})
        tk_keys = day.get("tk", [])
        for key in tk_keys:
            f, title = TK[key]
            t = {"kind": "tk", "text": f"Tae Kim · {title}",
                 "url": f"{TAE}/{f}.html"}
            # несколько глав Tae Kim в один день — в группу: в просмотре листаются каруселью
            if len(tk_keys) > 1:
                t["group"] = f"tk-w{wi}-d{di}"
            tasks.append(t)
        if kj:
            tasks.append({"kind": "kanji", "text": " ".join(kj),
                          "url": f"{NM}/kanji/{kj[0]}"})
        if di < study_days and not day.get("review"):
            tasks.append({"kind": "words",
                          "text": f"Слова N5: 10–12 новых · «{w['vocab']}»",
                          "url": f"{NM}/vocab?level=N5&new=1"})
        if day.get("review"):
            tasks.append({"kind": "review", "text": day["review"]})
        if day.get("test"):
            tasks.append({"kind": "test", "text": day["test"]})
        if day.get("final"):
            tasks.append({"kind": "final", "text": day["final"]})
        kind = "final" if day.get("final") else ("review" if day.get("review") and not day.get("g") else "study")
        days.append({"kind": kind, "title": "", "tasks": tasks})
    return {"theme": w["theme"], "vocab": w["vocab"], "kanji": w["kanji"],
            "materials": materials, "days": days}

plan = {"name": "JLPT N5 за 2 месяца", "weeks": [build_week(w, wi) for wi, w in enumerate(WEEKS)]}

strips = []
for i in range(1, 9):
    with open(os.path.join(DEMO, f"week{i}.jpg"), "rb") as f:
        strips.append("data:image/jpeg;base64," + base64.b64encode(f.read()).decode("ascii"))

payload = {
    "app": "naminori-plans-builder", "version": 4,
    "plan": plan, "strips": strips,
    "imageName": "hokusai.jpg (нарезка демо)", "source": "",
    "migratedFrom": "naminori-plans-demo",
}

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(payload, f, ensure_ascii=False)

days = sum(len(w["days"]) for w in plan["weeks"])
tasks = sum(len(d["tasks"]) for w in plan["weeks"] for d in w["days"])
print(f"OK: {len(plan['weeks'])} weeks, {days} days, {tasks} tasks -> {OUT} ({os.path.getsize(OUT)//1024} KB)")