"""
Deterministic rule-based wellness & routine coach (fallback when Gemini is
unconfigured, unavailable, or returns invalid output).

Supports English ("en") and simple Tamil ("ta").
"""
import hashlib

# Tamil translations below are kept short and simple — needs native proofreading.

_HYDRATION_ACTIVITY_EN = [
    {
        "title": "Keep water nearby",
        "text": "Keep a full glass or bottle of water next to your daily medicine spot to stay hydrated.",
        "category": "hydration",
    },
    {
        "title": "Take a short walk",
        "text": "A gentle 10-minute walk after a meal supports circulation, mood, and steady daily energy.",
        "category": "activity",
    },
    {
        "title": "Sip water regularly",
        "text": "Drinking small amounts of water through the day helps prevent afternoon tiredness.",
        "category": "hydration",
    },
    {
        "title": "Gentle morning stretch",
        "text": "Five minutes of light stretching after waking up helps stiffness and keeps joints moving.",
        "category": "activity",
    },
]

_FAMILY_EN = [
    {
        "title": "Stay connected with family",
        "text": "Check in with a family member or trusted contact today — sharing routines keeps everyone reassured.",
        "category": "family",
    },
    {
        "title": "Share your routine",
        "text": "Let a loved one know your usual schedule so they can cheer you on and check in gently.",
        "category": "family",
    },
]

_STARTER_ROUTINE_EN = [
    {
        "title": "Pair doses with daily habits",
        "text": "Keep your routine next to something you never skip, like morning tea or brushing your teeth.",
        "category": "routine",
    },
    {
        "title": "Keep a consistent sleep time",
        "text": "Going to bed and waking at the same hour makes every daytime habit easier to remember.",
        "category": "sleep",
    },
]

_BUCKET_TIPS_EN = {
    "morning": {
        "title": "Anchor your morning routine",
        "text": "Morning doses had a few misses recently. Try linking them directly to breakfast or morning tea.",
        "category": "routine",
    },
    "afternoon": {
        "title": "Link afternoons to lunch",
        "text": "Afternoon schedules can get busy. Pair your midday routine with lunch and keep a glass of water ready.",
        "category": "routine",
    },
    "evening": {
        "title": "Link evening doses to dinner",
        "text": "Evening routines are easiest to keep when paired with dinner time or an evening TV show.",
        "category": "routine",
    },
    "night": {
        "title": "Pair night doses with bedtime",
        "text": "Keep a gentle cue near your bedside table so night routines happen right before sleep.",
        "category": "sleep",
    },
}

_ALARM_TIP_EN = {
    "title": "Set a daily alarm",
    "text": "Setting a gentle daily phone alarm 5 minutes ahead helps keep doses right on time.",
    "category": "routine",
}

_MEAL_TIP_EN = {
    "title": "Keep meals on a steady schedule",
    "text": "Eating balanced meals at regular hours supports steady energy and anchors your daily routine.",
    "category": "nutrition",
}

_STREAK_EN = [
    {
        "title": "Protect your momentum",
        "text": "Your steady rhythm is paying off. Keep your doses in a visible, familiar spot each day.",
        "category": "routine",
    },
    {
        "title": "Rest well tonight",
        "text": "Good sleep keeps memory sharp and helps maintain your strong daily routine tomorrow.",
        "category": "sleep",
    },
]


# ── Tamil strings (needs native proofreading) ─────────────────────────────────

_HYDRATION_ACTIVITY_TA = [
    # Needs native proofreading
    {
        "title": "தண்ணீர் அருகில் வைக்கவும்",
        "text": "தினமும் போதிய தண்ணீர் குடிக்க, மருந்து வைக்கும் இடத்திற்கு அருகில் ஒரு டம்ளர் தண்ணீர் வைக்கவும்.",
        "category": "hydration",
    },
    # Needs native proofreading
    {
        "title": "சிறிய நடைப்பயிற்சி",
        "text": "உணவுக்குப் பிறகு 10 நிமிடம் மெதுவாக நடப்பது உடலுக்கு சுறுசுறுப்பும் மன மகிழ்ச்சியும் தரும்.",
        "category": "activity",
    },
    # Needs native proofreading
    {
        "title": "அடிக்கடி தண்ணீர் குடிக்கவும்",
        "text": "பகலில் சிறிது சிறிதாக தண்ணீர் குடிப்பது சோர்வைக் குறைக்க உதவும்.",
        "category": "hydration",
    },
]

_FAMILY_TA = [
    # Needs native proofreading
    {
        "title": "குடும்பத்துடன் பேசுங்கள்",
        "text": "இன்று உங்கள் குடும்பத்தினர் அல்லது நம்பிக்கையான நபரிடம் சிறிது நேரம் பேசுங்கள்.",
        "category": "family",
    },
    # Needs native proofreading
    {
        "title": "தினசரி பழக்கத்தைப் பகிருங்கள்",
        "text": "உங்கள் அன்றாட நேர அட்டவணையை குடும்பத்தாருடன் பகிர்வது இருவருக்கும் நிம்மதி தரும்.",
        "category": "family",
    },
]

_STARTER_ROUTINE_TA = [
    # Needs native proofreading
    {
        "title": "தினசரி பழக்கத்துடன் இணைக்கவும்",
        "text": "காலை தேநீர் அல்லது பல் துலக்கும் பழக்கத்துடன் உங்கள் தினசரி நேரத்தை இணைத்து வைக்கவும்.",
        "category": "routine",
    },
    # Needs native proofreading
    {
        "title": "நல்ல தூக்க நேரம்",
        "text": "தினமும் ஒரே நேரத்தில் தூங்கி எழுவது அன்றாட பழக்கங்களை மறக்காமல் இருக்க உதவும்.",
        "category": "sleep",
    },
]

_BUCKET_TIPS_TA = {
    # Needs native proofreading
    "morning": {
        "title": "காலை நேரப் பழக்கம்",
        "text": "காலை நேரத்தை காலை உணவு அல்லது தேநீர் நேரத்துடன் இணைத்து நினைவில் கொள்ளுங்கள்.",
        "category": "routine",
    },
    # Needs native proofreading
    "afternoon": {
        "title": "மதிய நேர நினைவூட்டல்",
        "text": "மதிய உணவிற்குப் பிறகு உடனே நினைவுபடுத்த ஒரு சிறிய குறிப்பு வைக்கவும்.",
        "category": "routine",
    },
    # Needs native proofreading
    "evening": {
        "title": "மாலை நேரப் பழக்கம்",
        "text": "மாலை நேரத்தை இரவு உணவு அல்லது மாலை தேநீர் நேரத்துடன் இணைக்கவும்.",
        "category": "routine",
    },
    # Needs native proofreading
    "night": {
        "title": "இரவு தூக்க நேரப் பழக்கம்",
        "text": "இரவு நேரத்தை படுக்கைக்குச் செல்லும் பழக்கத்துடன் இணைத்து நினைவில் கொள்ளுங்கள்.",
        "category": "sleep",
    },
}

_ALARM_TIP_TA = {
    # Needs native proofreading
    "title": "தினசரி அலாரம் வைக்கவும்",
    "text": "சரியான நேரத்தில் நினைவில் கொள்ள உங்கள் போனில் தினசரி அலாரம் அமைக்கவும்.",
    "category": "routine",
}

_MEAL_TIP_TA = {
    # Needs native proofreading
    "title": "சீரான உணவு நேரம்",
    "text": "தினமும் ஒரே நேரத்தில் சத்தான உணவு உண்பது நல்ல ஆரோக்கியத்திற்கு உதவும்.",
    "category": "nutrition",
}

_STREAK_TA = [
    # Needs native proofreading
    {
        "title": "சிறப்பான தொடர்ச்சி",
        "text": "உங்கள் அன்றாட ஒழுங்கு மிக நன்றாக உள்ளது. இதே பழக்கத்தைத் தொடர்ந்து கடைப்பிடியுங்கள்.",
        "category": "routine",
    },
    # Needs native proofreading
    {
        "title": "நல்ல ஓய்வு எடுங்கள்",
        "text": "போதுமான இரவு தூக்கம் நாளைய சுறுசுறுப்புக்கும் நினைவாற்றலுக்கும் உதவும்.",
        "category": "sleep",
    },
]


def _pick_index(seed_str: str, length: int) -> int:
    digest = hashlib.sha256(seed_str.encode("utf-8")).digest()
    return int.from_bytes(digest[:4], "big") % length


def build_fallback_tips(
    coach_input: dict,
    date_str: str = "",
    user_id: str = "",
    salt: int = 0,
) -> dict:
    """
    Build deterministic rule-based tips from sanitized `coach_input`.
    Varies deterministically by date (and optional refresh salt).
    Returns {"summary": str, "tips": [{"title", "text", "category"}, ...]}.
    """
    lang = "ta" if coach_input.get("language") == "ta" else "en"
    adherence = coach_input.get("adherence_percent")
    on_time = coach_input.get("on_time_percent")
    streak = int(coach_input.get("streak_days") or 0)
    weakest = coach_input.get("weakest_bucket")

    seed = f"{user_id}:{date_str}:{lang}:{salt}"
    tips = []

    if lang == "ta":
        # Needs native proofreading
        if adherence is None:
            summary = "புதிய தொடக்கம்! எளிய தினசரி பழக்கங்களுடன் உங்கள் ஆரோக்கிய பயணத்தைத் தொடங்குங்கள்."
            tips.append(_STARTER_ROUTINE_TA[_pick_index(seed + ":start", len(_STARTER_ROUTINE_TA))])
            tips.append(_MEAL_TIP_TA)
        elif adherence >= 90:
            if streak > 0:
                summary = f"மிகச் சிறப்பு! கடந்த 7 நாட்களில் {adherence}% மற்றும் {streak} நாள் தொடர்ச்சி."
            else:
                summary = f"மிகச் சிறப்பு! கடந்த 7 நாட்களில் {adherence}% ஒழுங்கைப் பராமரித்துள்ளீர்கள்."
            tips.append(_STREAK_TA[_pick_index(seed + ":streak", len(_STREAK_TA))])
        else:
            summary = f"கடந்த 7 நாட்களில் {adherence}% பதிவு. சிறிய பழக்கங்கள் இதை மேலும் உயர்த்தும்."

        if weakest and weakest.get("adherence_percent") is not None and weakest["adherence_percent"] < 70:
            b_tip = _BUCKET_TIPS_TA.get(weakest.get("bucket"))
            if b_tip and b_tip not in tips:
                tips.append(b_tip)

        if on_time is not None and on_time < 75 and len(tips) < 3:
            if _ALARM_TIP_TA not in tips:
                tips.append(_ALARM_TIP_TA)

        # Always include one hydration/activity tip and one family tip
        ha_tip = _HYDRATION_ACTIVITY_TA[_pick_index(seed + ":ha", len(_HYDRATION_ACTIVITY_TA))]
        fam_tip = _FAMILY_TA[_pick_index(seed + ":fam", len(_FAMILY_TA))]
        tips.append(ha_tip)
        tips.append(fam_tip)

        # Top up to at least 3 tips if needed
        if len(tips) < 3:
            for extra in [_MEAL_TIP_TA, _STARTER_ROUTINE_TA[0], _STARTER_ROUTINE_TA[1]]:
                if extra not in tips and len(tips) < 3:
                    tips.append(extra)

        return {"summary": summary[:240], "tips": tips[:4]}

    # English ("en")
    if adherence is None:
        summary = "Fresh start! Build steady daily habits around meals, water, and rest."
        tips.append(_STARTER_ROUTINE_EN[_pick_index(seed + ":start", len(_STARTER_ROUTINE_EN))])
        tips.append(_MEAL_TIP_EN)
    elif adherence >= 90:
        if streak > 0:
            summary = f"Great consistency at {adherence}% over the last 7 days with a {streak}-day streak!"
        else:
            summary = f"Great consistency at {adherence}% over the last 7 days — keep up your steady routine!"
        tips.append(_STREAK_EN[_pick_index(seed + ":streak", len(_STREAK_EN))])
    else:
        summary = f"You reached {adherence}% over the last 7 days. Small routine tweaks can make every day smoother."

    if weakest and weakest.get("adherence_percent") is not None and weakest["adherence_percent"] < 70:
        b_tip = _BUCKET_TIPS_EN.get(weakest.get("bucket"))
        if b_tip and b_tip not in tips:
            tips.append(b_tip)

    if on_time is not None and on_time < 75 and len(tips) < 3:
        if _ALARM_TIP_EN not in tips:
            tips.append(_ALARM_TIP_EN)

    # Always include one hydration/activity tip and one family-contact tip
    ha_tip = _HYDRATION_ACTIVITY_EN[_pick_index(seed + ":ha", len(_HYDRATION_ACTIVITY_EN))]
    fam_tip = _FAMILY_EN[_pick_index(seed + ":fam", len(_FAMILY_EN))]
    tips.append(ha_tip)
    tips.append(fam_tip)

    if len(tips) < 3:
        for extra in [_MEAL_TIP_EN, _STARTER_ROUTINE_EN[0], _STARTER_ROUTINE_EN[1]]:
            if extra not in tips and len(tips) < 3:
                tips.append(extra)

    return {"summary": summary[:240], "tips": tips[:4]}
