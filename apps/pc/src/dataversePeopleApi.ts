import './dataverseRuntimeDataSourcesInfo'
import { SystemusersService } from './generated/services/SystemusersService'
import { TeamsService } from './generated/services/TeamsService'
import { pageOptions, retrieveAllPages } from './dataversePaging'
import { createPeopleApi, PERSON_SELECT } from './peopleDirectory'

/** 人物カードとヘルプの一覧。読み取りだけで、行の可視性は Dataverse の権限に任せる（一般の利用者も読めることを DevTest で確認、2026-11-29）。 */
export const dataversePeopleApi = createPeopleApi({
  getUser: async id => {
    const result = await SystemusersService.get(id, {select: PERSON_SELECT})
    return {success: result.success, data: result.data, error: result.error}
  },
  listUsers: async filter => retrieveAllPages('利用者', skipToken => SystemusersService.getAll(pageOptions({select: PERSON_SELECT, filter, orderBy: ['fullname asc']}, skipToken))),
  listTeams: async filter => {
    const result = await TeamsService.getAll({select: ['teamid', 'name'], filter, orderBy: ['name asc'], top: 20})
    return {success: result.success, data: result.data, error: result.error}
  },
})
