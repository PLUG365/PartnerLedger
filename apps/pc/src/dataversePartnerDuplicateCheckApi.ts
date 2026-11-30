import { parseContactDirectory } from './contactDirectory'
import { contactDirectoryActiveFilter, contactDirectorySelect } from './dataverseContactDirectoryApi'
import { Pl_CheckPartnerDuplicateService } from './generated/services/Pl_CheckPartnerDuplicateService'
import { Pl_contactsService } from './generated/services/Pl_contactsService'
import {
  createContactDuplicateCheckApi,
  createPartnerDuplicateCheckApi,
  type ContactDuplicateCheckApi,
  type PartnerDuplicateCheckApi,
} from './partnerDuplicateCheck'

export const dataversePartnerDuplicateCheckApi: PartnerDuplicateCheckApi = createPartnerDuplicateCheckApi(
  ({pl_companyname, pl_phone}) => Pl_CheckPartnerDuplicateService.pl_CheckPartnerDuplicate(pl_companyname, pl_phone),
)

/** 照合先の取引先に属する、在籍・休職の担当者（退職・削除済みと非アクティブを除く）。partnerId は検証済みGUID。 */
export function contactDuplicateCheckFilter(partnerId: string): string {
  return `${contactDirectoryActiveFilter} and _pl_partnerlookup_value eq ${partnerId}`
}

export const dataverseContactDuplicateCheckApi: ContactDuplicateCheckApi = createContactDuplicateCheckApi(
  async (partnerId, skipToken) => {
    const result = await Pl_contactsService.getAll({
      select: contactDirectorySelect,
      filter: contactDuplicateCheckFilter(partnerId),
      maxPageSize: 500,
      ...(skipToken ? {skipToken} : {}),
    })
    return {success: result.success, data: result.data, skipToken: result.skipToken}
  },
  parseContactDirectory,
)
