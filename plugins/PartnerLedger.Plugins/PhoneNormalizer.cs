using System.Text;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// 取引先の代表電話を重複照合用に正規化する（NFKC変換のうえ数字のみ抽出）。
    /// 6桁未満の短い番号は誤一致・総当たり防止のため照合対象外（null）とする。
    /// </summary>
    public static class PhoneNormalizer
    {
        public const int MinimumMatchDigits = 6;
        public const int MaxStoredLength = 32;

        public static string? Normalize(string? input)
        {
            if (string.IsNullOrWhiteSpace(input)) return null;

            string compatibilityNormalized;
            try
            {
                compatibilityNormalized = input!.Normalize(NormalizationForm.FormKC);
            }
            catch
            {
                return null;
            }

            var digits = new StringBuilder(compatibilityNormalized.Length);
            foreach (var ch in compatibilityNormalized)
            {
                if (ch >= '0' && ch <= '9')
                {
                    digits.Append(ch);
                }
            }

            if (digits.Length < MinimumMatchDigits) return null;
            var result = digits.ToString();
            return result.Length <= MaxStoredLength ? result : result.Substring(0, MaxStoredLength);
        }
    }
}
