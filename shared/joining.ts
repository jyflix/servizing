import type { Pair } from './say'

/**
 * Without a text service a joining link opens one role and no other, because somebody else may have held it first. Whoever wants another
 * role of theirs, or a PIN, which opens all of them, is told what does: their own number, or a new link where there is no way back in without one.
 */
export const oneRoleOnly = (canComeBack: boolean): Pair =>
  canComeBack
    ? ['You came in with a joining link. Sign out and sign in with your mobile number first.', 'आप जुड़ने के लिंक से आए हैं। पहले साइन आउट करें, फिर अपने मोबाइल नंबर से साइन इन करें।']
    : ['Your joining link was for one role only. Ask the office for a new one that opens everything you do.', 'आपका जुड़ने का लिंक सिर्फ़ एक भूमिका के लिए था। ऑफिस से नया लिंक मांगें, जो आपकी सब भूमिकाएं खोल दे।']
