/*!
 * Copyright (C) Microsoft Corporation. All rights reserved.
 * This file is auto-generated. Do not modify it manually.
 * Changes to this file may be overwritten.
 */

export const dataSourcesInfo = {
  "pl_bulletinposts": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_bulletinpostid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_businesscardreviews": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_businesscardreviewid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_capturebatchs": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_capturebatchid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_cardcaptures": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_cardcaptureid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_cardinputversions": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_cardinputversionid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_checkpartnerduplicate": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "pl_CheckPartnerDuplicate": {
        "path": "/api/data/v9.2/pl_CheckPartnerDuplicate",
        "method": "POST",
        "parameters": [
          {
            "name": "pl_companyname",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "pl_phone",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "pl_contacts": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_contactid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_contracts": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_contractid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_contracttypes": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_contracttypeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_ocrjobs": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_ocrjobid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_partners": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_partnerid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_partnersharesettings": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_partnersharesettingid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_requests": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_requestid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_settingses": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_settingsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pl_submissionversions": {
    "tableId": "",
    "version": "",
    "primaryKey": "pl_submissionversionid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "retrieveprincipalaccess": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "RetrievePrincipalAccess": {
        "path": "/api/data/v9.2/systemusers({id})/Microsoft.Dynamics.CRM.RetrievePrincipalAccess",
        "method": "GET",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "type": "string",
            "format": "guid"
          },
          {
            "name": "Target",
            "in": "query",
            "required": true,
            "type": "object"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "systemusers": {
    "tableId": "",
    "version": "",
    "primaryKey": "systemuserid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "teams": {
    "tableId": "",
    "version": "",
    "primaryKey": "teamid",
    "dataSourceType": "Dataverse",
    "apis": {}
  }
};
