import {createContext} from 'react'
import type {PeopleApi} from '../../peopleDirectory'

/** 人物カードが人の情報を読む先。App で Dataverse を渡す。渡されていない画面（テストなど）では名前だけを出す。 */
export const PeopleApiContext = createContext<PeopleApi | undefined>(undefined)
