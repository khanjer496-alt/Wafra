package expo.modules.notificationreader

import java.text.Normalizer

/**
 * A one-time code, a PIN or a password shown with its digits, in the languages of the world.
 *
 * An app that is a bank by its own name hands over every notice that holds a figure, so its codes
 * would reach the encrypted queue too. Asked only about such apps: SensitiveNotificationFilter has
 * already refused the wordings it knows in every notice.
 *
 * Careful in one direction: a payment that prints an authorisation or an operation code is kept.
 * finance-app-admission.test.cjs holds both kinds.
 */
internal object OneTimeCodes {
  private const val WORDS =
    """(?:e-?)?m?otps?|smsotp|(?:m|sms|push|foto|chip|mobile)-?tan|tan(?=\s*(?:ist|lautet|:|für|zur))|pin|tac|""" +
    """one[ -]time\s\p{L}+|pass-?codes?|codes?|kode[nr]?|koden|koodi\p{L}*|kood(?:i|iga)?|""" +
    """kod(?:u|un|unuz|unu|as|ą|em|om|a|i|e|y)?|\p{L}*k[óò]ð\p{L}{1,3}|kòd|""" +
    """k[óo]d(?:ja|ot|od|om|u|y|em|igo|igu)?|cod(?:ul)?|c[óo]digo|codi|codice|kodea|clave|contrase[ñn]a|senha|""" +
    """palavra-passe|token|parol\p{L}{0,3}|parool\p{L}*|password|passwort|passord|l[öo]senord\p{L}{0,2}|""" +
    """wachtwoord|adgangskode|has[łl][oa]|heslo|jelsz[óo]|lozink\p{L}|geslo|zaporka|salasana|tunnusluku|""" +
    """(?:vahvistus|turva|tunnistus|kinnitus|kertakäyttö)koo\p{L}*|""" +
    """(?:sicherheits|verifi[sz]ierungs|best[äa]tigungs|einmal|anmelde|zugangs|freigabe|aktivierungs|login|verificatie|beveiligings|inlog|authenticatie|activatie|bevestigings|engangs|engångs|sikkerheds|sikkerhets|säkerhets|bekræftelses|bekreftelses|bekräftelse|verifikasjons|verifikations|verifierings|verifikasie)kod(?:e|en)?|""" +
    """(?:sicherheits|verifi[sz]ierungs|best[äa]tigungs|einmal|anmelde|zugangs|freigabe|aktivierungs|login|verificatie|beveiligings|inlog|authenticatie|activatie|bevestigings)code|""" +
    """[şs]ifr\p{L}{1,5}|m[ãa]\s(?:x[áa]c\s(?:th[ựu]c|nh[ậa]n)|otp|k[íi]ch\s?ho[ạa]t)|msimbo|""" +
    """namba\sya\s(?:uthibitisho|siri)|kodi|kaody|koodhka|lambarka\s(?:xaqiijinta|sirta)|код\p{L}{0,3}|пароль|""" +
    """парол\p{L}{1,2}|парола|лозинк\p{L}|κωδικ\p{L}{1,3}|קוד|סיסמ\p{L}{1,3}|הקוד|(?:ال)?رمز\p{L}{0,2}|""" +
    """(?:ال)?كود|(?:ال)?رقم\sالسري|كلمة\s(?:ال)?(?:مرور|سر)\p{L}{0,2}|کد|گذرواژه|پسورد|کوڈ|कोड|ओटीपी|पासवर्ड|""" +
    """কোড|ওটিপি|පාස්වර්ඩ්|කේතය|კოდი\p{L}*|პაროლ\p{L}*|կոդ\p{L}*|գաղտնաբառ\p{L}*|ኮድ\p{L}*|የይለፍ\sቃል"""

  /** Languages that write no spaces: the word may stand against its neighbours. */
  private const val GLUED =
    """รหัส|ລະຫັດ|លេខកូដ|កូដ|ကုဒ်|验证码|驗證碼|校验码|动态码|動態碼|密码|密碼|認證碼|认证码|確認コード|認証コード|認証番号|セキュリティコード|ワンタイムコード|パスワード|""" +
    """暗証番号|인증번호|인증코드|비밀번호|보안코드|패스워드"""

  /** "Approval code", "sort code", "işlem kodu": not the code of a person. */
  private const val OTHER_CODE_BEFORE =
    """(?<!(?:""" +
      """approval|auth(?:ori[sz]ation)?|biller|branch|sort|swift|ifsc|bic|merchant|agent|till|transaction|trx|""" +
      """txn|tran|transfer|reference|ref|operation|bank|country|store|terminal|pos|bar|qr|promo|coupon|voucher|""" +
      """discount|customer|client|user|member|area|post|postal|zip|product|service|payment|receipt|tracking|rate|""" +
      """company|invoice|autorizaci[óo]n|aprobaci[óo]n|aprova[çc][ãa]o|autoriza[çc][ãa]o|[iİ][şs]lem|referans|""" +
      """[şs]ube|m[üu][şs]teri|[üu]ye|[üu]r[üu]n|provizyon|ავტორიზაციის|ტრანზაქციის""" +
      """)[\s_-])"""

  /** "Code of operation", "код операции", "รหัสอ้างอิง": the same, said behind the word. */
  private const val OTHER_CODE_BEHIND =
    """trans|bill|rastreo|seguim|track|opera|refer|autori[sz]|autor|approv|aprob|aprov|appro|merch|agent|till|""" +
    """branch|ifsc|swift|bic|sort|sucurs|comerc|estab|txn|trx|pos|atm|qr|bar|promo|coup|kupon|offer|disc|post|""" +
    """zip|bank|cust|client|receipt|compro|recib|factur|invoice|ref|seri|авториз|операц|транз|одобр|promokod|""" +
    """scan|сч[её]т|sale|bayar|pembayar|book|order|pesan|tiket|ticket|العملي|المرجع|الدفع|السداد|المفوتر|""" +
    """الفاتور|الخدمة|المعامل|الحوال|المستفيد|پیگیری|رهگیری|مرجع|پذیرنده|شعبه|ملی|تراکنش|شناسه|پستی|ارجاع|""" +
    """אישור|עסקה|อ้างอิง|ร้าน|ลูกค้า|รายการ|สาขา|ธุรกรรม|อนุมัติ|ອ້າງອີງ|ប្រតិបត្តិការ|យោង|ტრანზაქ|ავტორიზ"""

  private const val WORD = """(?:(?<![\p{L}\p{N}])""" + OTHER_CODE_BEFORE + "(?:" + WORDS + """)(?![\p{L}\p{N}])|""" + GLUED + ")"

  /** Four to eight digits that are no part of a price, a date, a card or a longer number. */
  private const val DIGITS =
    """(?<![\p{Nd}A-Za-z*•·●∗#/+]|\p{Nd}[.,:\s-])(?:\p{Nd}{4,8}|\p{Nd}{3}[\s-]\p{Nd}{3})(?!\p{Nd}|[.:/-]\p{Nd}|,\p{Nd}{2}|\s?[*•·%]|\s\p{Nd})"""
  private const val BETWEEN = "(?:(?!(?:" + OTHER_CODE_BEHIND + """))[^\p{Nd}\n.!?*•\p{Sc}]){0,40}?"""

  /** "OTP for your purchase of LKR 8,990.00 at DARAZ is 582047". */
  private const val SENTENCE = """(?:[^\n.!?]|\.\S){0,130}?"""
  private const val SAYS =
    """(?:(?<=\s)(?:is|es|est|ist|lautet|[eèéê]|je|este|est[aá]|jest|är|er|on|είναι|eshte|është|هو|هي|هی|是|це|ye|ni)|[:=])\s{0,2}"""

  private val CODE = Regex(
    WORD + """[)\]]?""" + BETWEEN + """[.:]?\s?""" + DIGITS + "|" + DIGITS + BETWEEN + WORD + "|" + WORD + SENTENCE + SAYS + DIGITS,
    RegexOption.IGNORE_CASE,
  )

  /** Words that name nothing else, so the code may stand behind an amount. A bare "code" there is the bank's own. */
  private val SURE = Regex(
    """^(?:(?:e-?)?m?otp|one[ -]time|tac|(?:sms|m|push|mobile)-?tan|رمز|كلمة|رقم)|""" +
      """(?:pass|has[łl]o|heslo|парол|parol|[şs]ifr|contrase|senha|jelsz|lozink|geslo|zapork|salasana|tunnus|wachtw|adgang|l[öo]senord|verifi|confirm|einmal|bestätig|freigabe|dogrulama|doğrulama|验证|驗證|認証|認證|인증)""",
    RegexOption.IGNORE_CASE,
  )

  private val DIGIT = Regex("""\p{Nd}""")
  private val NUMBER = Regex("""^[\p{Nd}\s-]*\p{Nd}|\p{Nd}[\p{Nd}\s-]*$""")
  // Capitals are what makes these a currency: never without regard to case.
  private val MONEY_BEHIND = Regex("""^\s?(?:\p{Sc}|\p{Lu}{2,4}(?![\p{L}\p{N}]))""")
  private val MONEY_AHEAD = Regex("""(?:\p{Sc}|(?<!\p{L})(?!(?:OTP|TAC|PIN|TAN|SMS|COD|KOD)\s)\p{Lu}{2,4})\s$""")

  private const val MAX_CHARS = 1200

  fun appearIn(text: String): Boolean {
    val body = Normalizer.normalize(text.take(MAX_CHARS), Normalizer.Form.NFKC)
    return CODE.findAll(body).any { found ->
      val number = NUMBER.find(found.value) ?: return@any false
      val start = found.range.first + number.range.first
      val opensWithIt = found.value.first().isDigit()
      !MONEY_BEHIND.containsMatchIn(body.substring(start + number.value.length)) && !MONEY_AHEAD.containsMatchIn(body.substring(0, start)) &&
        (!DIGIT.containsMatchIn(body.substring(0, found.range.first)) || (!opensWithIt && SURE.containsMatchIn(found.value)))
    }
  }
}
