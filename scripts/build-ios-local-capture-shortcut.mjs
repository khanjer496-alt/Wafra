#!/usr/bin/env node

import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const APP_TEAM_ID = "UV7YN4GQ66";
const APP_BUNDLE_ID = "app.wafra.ios";
const SETUP_INTENT = "RecordWafraCaptureSetupProofIntent";
const STAGE_INTENT = "StageWafraLiveMessageIntent";
const STAGE_TEXT_INTENT = "StageWafraLiveTextIntent";
const FIND_MESSAGES = "com.apple.MobileSMS.MessageEntity";
export const IOS_LOCAL_CAPTURE_CATCHUP_LIMIT = 300;
export const IOS_LOCAL_CAPTURE_SETUP_CHECK_MARKER = "WAFRA_SETUP_CHECK_V1";

const ids = {
  noInputGroup: "C335E95B-5E0C-4455-A135-C598E297ECAE",
  setupProof: "6D39ED50-25D8-497F-B651-290645878561",
  catchupFind: "A8C4A13F-48E0-4B90-A8EE-65016E9C6E89",
  catchupRepeatGroup: "056DB282-A0ED-4DA6-A2A1-E4CB49A7305D",
  catchupSenderText: "5528A51D-6031-45C7-B148-14953531EED9",
  catchupMessageBody: "6FE51E1C-F71A-4531-B294-8775349DE462",
  catchupMessageGuid: "12CD25AD-05B1-4DBB-8560-10BC61BDE514",
  catchupGuidHash: "868CF71D-A8A4-49A9-872A-A5F7A9B7FCFB",
  catchupLowercaseHash: "04992CD4-87A9-470D-A340-D180E4528F77",
  catchupStage: "6808B616-C034-46D6-A2CE-927BD68D764E",
  senderText: "1233D840-DCE7-4FFD-9415-20736825C74F",
  messageBody: "DE001532-690F-465F-982A-DB5C8A6B560A",
  messageGuid: "633B29C7-23F7-4124-982E-C88E40A9D53E",
  guidHash: "C3BF02F3-896A-446C-91F7-3E005311B28F",
  lowercaseHash: "300400CB-8AE3-4F65-8CD2-7F9BB6D12465",
  stage: "7B9A112F-0C18-4D95-BFC5-C373523C16B6",
  inputType: "B9C299ED-2437-40C7-A839-194976CC7282",
  inputTypeGroup: "42D178D1-49EA-4BEF-9CE4-58FC30D00B37",
  fallbackText: "6C7FA999-6A5A-4CC0-886A-3BAE9A9ACBD1",
  fallbackStage: "3979D819-B1FA-49CB-B44C-768CD2ADDC84",
};

const actionOutputValue = (outputUUID, outputName) => ({
  Type: "ActionOutput",
  OutputUUID: outputUUID,
  OutputName: outputName,
});

const actionOutput = (outputUUID, outputName) => ({
  Value: actionOutputValue(outputUUID, outputName),
  WFSerializationType: "WFTextTokenAttachment",
});

const textToken = (string, attachmentsByRange = undefined) => ({
  Value: {
    string,
    ...(attachmentsByRange ? { attachmentsByRange } : {}),
  },
  WFSerializationType: "WFTextTokenString",
});

const outputTextToken = (outputUUID, outputName) =>
  textToken("\ufffc", {
    "{0, 1}": actionOutputValue(outputUUID, outputName),
  });

const extensionInputValue = (aggrandizements = []) => ({
  Type: "ExtensionInput",
  ...(aggrandizements.length > 0 ? { Aggrandizements: aggrandizements } : {}),
});

const extensionInput = (aggrandizements = []) => ({
  Value: extensionInputValue(aggrandizements),
  WFSerializationType: "WFTextTokenAttachment",
});

const extensionInputTextToken = (aggrandizements) =>
  textToken("\ufffc", {
    "{0, 1}": extensionInputValue(aggrandizements),
  });

const variableValue = (variableName, aggrandizements = []) => ({
  Type: "Variable",
  VariableName: variableName,
  ...(aggrandizements.length > 0 ? { Aggrandizements: aggrandizements } : {}),
});

const variable = (variableName, aggrandizements = []) => ({
  Value: variableValue(variableName, aggrandizements),
  WFSerializationType: "WFTextTokenAttachment",
});

const variableTextToken = (variableName, aggrandizements = []) =>
  textToken("\ufffc", {
    "{0, 1}": variableValue(variableName, aggrandizements),
  });

const property = (propertyName) => ({
  Type: "WFPropertyVariableAggrandizement",
  PropertyName: propertyName,
});

const stringCoercion = () => ({
  Type: "WFCoercionVariableAggrandizement",
  CoercionItemClass: "WFStringContentItem",
});

const appIntentDescriptor = (intent) => ({
  TeamIdentifier: APP_TEAM_ID,
  BundleIdentifier: APP_BUNDLE_ID,
  Name: "Wafra",
  AppIntentIdentifier: intent,
});

const textAction = (uuid, customOutputName, propertyName) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.gettext",
  WFWorkflowActionParameters: {
    UUID: uuid,
    CustomOutputName: customOutputName,
    WFTextActionText: extensionInputTextToken([
      property(propertyName),
      stringCoercion(),
    ]),
  },
});

const variableTextAction = (uuid, customOutputName, variableName, propertyName) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.gettext",
  WFWorkflowActionParameters: {
    UUID: uuid,
    CustomOutputName: customOutputName,
    WFTextActionText: variableTextToken(variableName, [
      property(propertyName),
      stringCoercion(),
    ]),
  },
});

const hashAction = (uuid, inputUUID, inputName) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.hash",
  WFWorkflowActionParameters: {
    UUID: uuid,
    WFInput: actionOutput(inputUUID, inputName),
    WFHashType: "SHA256",
  },
});

const lowercaseAction = (uuid, hashUUID) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.text.changecase",
  WFWorkflowActionParameters: {
    UUID: uuid,
    CustomOutputName: "Lowercase Message ID",
    WFCaseType: "lowercase",
    text: outputTextToken(hashUUID, "Hash"),
  },
});

const stageAction = ({ uuid, senderUUID, bodyUUID, eventIdUUID, observedAt }) => ({
  WFWorkflowActionIdentifier: `${APP_BUNDLE_ID}.${STAGE_INTENT}`,
  WFWorkflowActionParameters: {
    UUID: uuid,
    AppIntentDescriptor: appIntentDescriptor(STAGE_INTENT),
    sender: outputTextToken(senderUUID, "Sender Text"),
    body: outputTextToken(bodyUUID, "Message Body"),
    eventId: outputTextToken(eventIdUUID, "Lowercase Message ID"),
    observedAt,
  },
});

const stageTextAction = (uuid, bodyUUID) => ({
  WFWorkflowActionIdentifier: `${APP_BUNDLE_ID}.${STAGE_TEXT_INTENT}`,
  WFWorkflowActionParameters: {
    UUID: uuid,
    AppIntentDescriptor: appIntentDescriptor(STAGE_TEXT_INTENT),
    body: outputTextToken(bodyUUID, "Fallback Message Text"),
  },
});

const stopAction = () => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.exit",
  WFWorkflowActionParameters: {},
});

// The app sends this nonfinancial control text only for a verified new graph.
// Empty input still reaches the no-input lane; Message entities and ordinary text retain
// their existing capture path. Presence is checked before asking for input type.
const setupCheckActions = () => {
  const uuid = (number) => `C17E0000-0000-4000-8000-${String(number).padStart(12, "0")}`;
  const endIf = (number, group) => ({
    WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
    WFWorkflowActionParameters: { UUID: uuid(number), GroupingIdentifier: uuid(group), WFControlFlowMode: 2 },
  });
  return [
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
      WFWorkflowActionParameters: {
        UUID: uuid(1), GroupingIdentifier: uuid(101), WFControlFlowMode: 0,
        WFCondition: 100, WFInput: { Type: "Variable", Variable: extensionInput() },
      },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.getitemtype",
      WFWorkflowActionParameters: { UUID: uuid(2), WFInput: extensionInput() },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
      WFWorkflowActionParameters: {
        UUID: uuid(3), GroupingIdentifier: uuid(102), WFControlFlowMode: 0,
        WFCondition: 4, WFConditionalActionString: "Text",
        WFInput: { Type: "Variable", Variable: actionOutput(uuid(2), "Type") },
      },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
      WFWorkflowActionParameters: {
        UUID: uuid(4), GroupingIdentifier: uuid(103), WFControlFlowMode: 0,
        WFCondition: 4, WFConditionalActionString: IOS_LOCAL_CAPTURE_SETUP_CHECK_MARKER,
        WFInput: { Type: "Variable", Variable: extensionInput() },
      },
    },
    {
      WFWorkflowActionIdentifier: `${APP_BUNDLE_ID}.${SETUP_INTENT}`,
      WFWorkflowActionParameters: { UUID: uuid(5), AppIntentDescriptor: appIntentDescriptor(SETUP_INTENT) },
    },
    { ...stopAction(), WFWorkflowActionParameters: { UUID: uuid(6) } },
    endIf(7, 103),
    endIf(8, 102),
    endIf(9, 101),
  ];
};

const createLocalCaptureShortcut = () => {
  const actions = [
    ...setupCheckActions(),
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
      WFWorkflowActionParameters: {
        GroupingIdentifier: ids.noInputGroup,
        WFControlFlowMode: 0,
        WFCondition: 101,
        WFInput: {
          Type: "Variable",
          Variable: extensionInput(),
        },
      },
    },
    {
      WFWorkflowActionIdentifier: `${APP_BUNDLE_ID}.${SETUP_INTENT}`,
      WFWorkflowActionParameters: {
        UUID: ids.setupProof,
        AppIntentDescriptor: appIntentDescriptor(SETUP_INTENT),
      },
    },
    // Published v2 graph (keep byte-identical). Its no-input lane rereads the
    // newest Messages, but reads Sender and Content, which Find Messages rows do
    // not expose on iOS 26.1. On current binaries StageWafraLiveMessageIntent
    // ignores a blank body, so this lane stages nothing, and the app no longer
    // opens it for refresh. Capture v3 removes the lane entirely.
    {
      WFWorkflowActionIdentifier: FIND_MESSAGES,
      WFWorkflowActionParameters: {
        UUID: ids.catchupFind,
        AppIntentDescriptor: {
          TeamIdentifier: "0000000000",
          BundleIdentifier: "com.apple.MobileSMS",
          Name: "Messages",
          AppIntentIdentifier: "MessageEntity",
          ActionRequiresAppInstallation: true,
        },
        WFContentItemFilter: {
          WFSerializationType: "WFContentPredicateTableTemplate",
          Value: {
            WFActionParameterFilterPrefix: 1,
            WFContentPredicateBoundedDate: false,
            WFActionParameterFilterTemplates: [],
          },
        },
        WFContentItemSortProperty: "date",
        WFContentItemSortOrder: "Latest First",
        WFContentItemLimitEnabled: true,
        WFContentItemLimitNumber: IOS_LOCAL_CAPTURE_CATCHUP_LIMIT,
      },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.repeat.each",
      WFWorkflowActionParameters: {
        UUID: ids.catchupRepeatGroup,
        GroupingIdentifier: ids.catchupRepeatGroup,
        WFControlFlowMode: 0,
        WFInput: actionOutput(ids.catchupFind, "Message"),
      },
    },
    variableTextAction(ids.catchupSenderText, "Sender Text", "Repeat Item", "Sender"),
    variableTextAction(ids.catchupMessageBody, "Message Body", "Repeat Item", "Content"),
    variableTextAction(ids.catchupMessageGuid, "Message GUID", "Repeat Item", "GUID"),
    hashAction(ids.catchupGuidHash, ids.catchupMessageGuid, "Message GUID"),
    lowercaseAction(ids.catchupLowercaseHash, ids.catchupGuidHash),
    stageAction({
      uuid: ids.catchupStage,
      senderUUID: ids.catchupSenderText,
      bodyUUID: ids.catchupMessageBody,
      eventIdUUID: ids.catchupLowercaseHash,
      observedAt: variableTextToken("Repeat Item", [property("date")]),
    }),
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.repeat.each",
      WFWorkflowActionParameters: {
        GroupingIdentifier: ids.catchupRepeatGroup,
        WFControlFlowMode: 2,
      },
    },
    stopAction(),
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
      WFWorkflowActionParameters: {
        GroupingIdentifier: ids.noInputGroup,
        WFControlFlowMode: 2,
      },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.getitemtype",
      WFWorkflowActionParameters: {
        UUID: ids.inputType,
        WFInput: extensionInput(),
      },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
      WFWorkflowActionParameters: {
        GroupingIdentifier: ids.inputTypeGroup,
        WFControlFlowMode: 0,
        WFCondition: 4,
        WFConditionalActionString: "Text",
        WFInput: actionOutput(ids.inputType, "Type"),
      },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.gettext",
      WFWorkflowActionParameters: {
        UUID: ids.fallbackText,
        CustomOutputName: "Fallback Message Text",
        WFTextActionText: extensionInputTextToken([stringCoercion()]),
      },
    },
    stageTextAction(ids.fallbackStage, ids.fallbackText),
    stopAction(),
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
      WFWorkflowActionParameters: {
        GroupingIdentifier: ids.inputTypeGroup,
        WFControlFlowMode: 2,
      },
    },
    textAction(ids.senderText, "Sender Text", "Sender"),
    textAction(ids.messageBody, "Message Body", "Content"),
    textAction(ids.messageGuid, "Message GUID", "GUID"),
    hashAction(ids.guidHash, ids.messageGuid, "Message GUID"),
    lowercaseAction(ids.lowercaseHash, ids.guidHash),
    stageAction({
      uuid: ids.stage,
      senderUUID: ids.senderText,
      bodyUUID: ids.messageBody,
      eventIdUUID: ids.lowercaseHash,
      observedAt: extensionInputTextToken([property("date")]),
    }),
    stopAction(),
  ];

  return {
    WFWorkflowName: "Wafra Capture v2",
    WFWorkflowMinimumClientVersionString: "1106",
    WFWorkflowMinimumClientVersion: 1106,
    WFWorkflowIcon: {
      WFWorkflowIconStartColor: -314141441,
      WFWorkflowIconGlyphNumber: 61440,
    },
    WFWorkflowClientVersion: "4042.0.2.2",
    WFWorkflowHasOutputFallback: false,
    WFWorkflowOutputContentItemClasses: [],
    WFWorkflowInputContentItemClasses: [
      "WFStringContentItem",
      "WFMessageContentItem",
    ],
    WFWorkflowImportQuestions: [],
    WFWorkflowTypes: ["WFWorkflowTypeShowInSearch"],
    WFQuickActionSurfaces: [],
    WFWorkflowHasShortcutInputVariables: true,
    WFWorkflowActions: actions,
  };
};

export const IOS_LOCAL_CAPTURE_V3_SHORTCUT_NAME = "Wafra Capture v3";

// On iOS 26.1 the automation's Message input has Content and Sender but no Date,
// and GUID is not listed (docs/ios-shortcut-spec.md). v3 checks each field Apple
// may withhold with "has any value" instead of letting an empty field abort the
// run, and StageWafraLiveMessageIntent treats every parameter as optional.
//
// v3 has no Find Messages recovery lane. Find Messages rows carry Body, GUID
// and date but no Sender or Content (docs/test-evidence/
// ios-sender-field-2026-09-20.md), so rereading 300 newest Messages would stage
// every chat's text without a sender. A no-input run only records the v3 setup
// proof and stops; explicit History import is the recovery path.
const v3Ids = (() => {
  const uuid = (number) => `C17E0000-0000-4000-8000-${String(number).padStart(12, "0")}`;
  return {
    liveSender: uuid(311),
    liveBody: uuid(312),
    liveBodyGroup: uuid(313),
    liveGuidGroup: uuid(314),
    liveDateGroup: uuid(315),
    liveGuid: uuid(316),
    liveHash: uuid(317),
    liveLowercase: uuid(318),
    liveStage: uuid(319),
    liveUnidentifiedStage: uuid(320),
  };
})();

const hasAnyValue = (group, input) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
  WFWorkflowActionParameters: {
    GroupingIdentifier: group,
    WFControlFlowMode: 0,
    WFCondition: 100,
    WFInput: { Type: "Variable", Variable: input },
  },
});

const endIf = (group) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
  WFWorkflowActionParameters: { GroupingIdentifier: group, WFControlFlowMode: 2 },
});

const v3StageAction = ({ uuid, senderUUID, bodyUUID, eventIdUUID, observedAt }) => ({
  WFWorkflowActionIdentifier: `${APP_BUNDLE_ID}.${STAGE_INTENT}`,
  WFWorkflowActionParameters: {
    UUID: uuid,
    AppIntentDescriptor: appIntentDescriptor(STAGE_INTENT),
    ...(senderUUID ? { sender: outputTextToken(senderUUID, "Sender Text") } : {}),
    body: outputTextToken(bodyUUID, "Message Body"),
    ...(eventIdUUID ? { eventId: outputTextToken(eventIdUUID, "Lowercase Message ID") } : {}),
    ...(observedAt ? { observedAt } : {}),
  },
});

// The automation's Message input. SHA-256(GUID) plus the Message's own date is
// kept whenever Apple supplies both, so a replay is idempotent and matches the
// History import identity exactly. Otherwise the same Sender and Content stage
// without an identity: the app stamps a fresh queue UUID and the receipt time,
// and the ledger's same-event rule pairs that row with any History copy.
// Empty Content stops quietly.
const v3LiveMessageActions = () => {
  const x = v3Ids;
  return [
    textAction(x.liveSender, "Sender Text", "Sender"),
    textAction(x.liveBody, "Message Body", "Content"),
    hasAnyValue(x.liveBodyGroup, actionOutput(x.liveBody, "Message Body")),
    hasAnyValue(x.liveGuidGroup, extensionInput([property("GUID")])),
    hasAnyValue(x.liveDateGroup, extensionInput([property("date")])),
    textAction(x.liveGuid, "Message GUID", "GUID"),
    hashAction(x.liveHash, x.liveGuid, "Message GUID"),
    lowercaseAction(x.liveLowercase, x.liveHash),
    v3StageAction({
      uuid: x.liveStage,
      senderUUID: x.liveSender,
      bodyUUID: x.liveBody,
      eventIdUUID: x.liveLowercase,
      observedAt: extensionInputTextToken([property("date")]),
    }),
    stopAction(),
    endIf(x.liveDateGroup),
    endIf(x.liveGuidGroup),
    v3StageAction({
      uuid: x.liveUnidentifiedStage,
      senderUUID: x.liveSender,
      bodyUUID: x.liveBody,
    }),
    endIf(x.liveBodyGroup),
    stopAction(),
  ];
};

// The bundled v3 graph. Apple's Get Type returns localized
// display names, so obtain the comparison value from a known Text action on
// the same device. Both the setup-control branch and ordinary text capture
// must compare against that value. Keep the published v2 graph byte-identical;
// its runtime behaviour on current binaries is described at its no-input lane.
const createLocalCaptureV3Shortcut = () => {
  const shortcut = createLocalCaptureShortcut();
  const referenceText = "C17E0000-0000-4000-8000-000000000201";
  const referenceType = "C17E0000-0000-4000-8000-000000000202";
  for (const action of shortcut.WFWorkflowActions) {
    const parameters = action.WFWorkflowActionParameters;
    if (action.WFWorkflowActionIdentifier === `${APP_BUNDLE_ID}.${SETUP_INTENT}`) {
      // A successful old graph must not satisfy the v3 installation check.
      const intent = "RecordWafraCaptureV3SetupProofIntent";
      action.WFWorkflowActionIdentifier = `${APP_BUNDLE_ID}.${intent}`;
      parameters.AppIntentDescriptor = appIntentDescriptor(intent);
    }
    if (parameters.WFConditionalActionString === "Text") {
      parameters.WFConditionalActionString = outputTextToken(referenceType, "Type");
    }
  }
  shortcut.WFWorkflowActions.unshift(
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.gettext",
      WFWorkflowActionParameters: {
        UUID: referenceText,
        WFTextActionText: "Wafra",
      },
    },
    {
      WFWorkflowActionIdentifier: "is.workflow.actions.getitemtype",
      WFWorkflowActionParameters: {
        UUID: referenceType,
        WFInput: actionOutput(referenceText, "Text"),
      },
    },
  );
  const actions = shortcut.WFWorkflowActions;
  const indexOf = (uuid) => {
    const index = actions.findIndex((action) => action.WFWorkflowActionParameters.UUID === uuid);
    if (index < 0) throw new Error(`v3 source action ${uuid} is missing`);
    return index;
  };
  const findStart = indexOf(ids.catchupFind);
  const repeatEnd = actions.findIndex((action, index) => index > findStart &&
    action.WFWorkflowActionParameters.GroupingIdentifier === ids.catchupRepeatGroup &&
    action.WFWorkflowActionParameters.WFControlFlowMode === 2);
  if (repeatEnd < 0) throw new Error("v3 source catch-up loop is missing");
  actions.splice(findStart, repeatEnd - findStart + 1);
  const liveStart = indexOf(ids.senderText);
  actions.splice(liveStart, actions.length - liveStart, ...v3LiveMessageActions());
  // Simulator 26.1 execution qualified these two condition bindings with
  // native setup proof and nonfinancial text admission. Message delivery is
  // still a separate runtime check; its original extraction lane is unchanged.
  const textUUID = "C17E0000-0000-4000-8000-000000000203";
  const index = shortcut.WFWorkflowActions.findIndex((action) =>
    action.WFWorkflowActionParameters.WFConditionalActionString === IOS_LOCAL_CAPTURE_SETUP_CHECK_MARKER);
  if (index < 0) throw new Error("v3 setup marker comparison is missing");
  shortcut.WFWorkflowActions[index].WFWorkflowActionParameters.WFInput = {
    Type: "Variable",
    Variable: actionOutput(textUUID, "Setup Check Text"),
  };
  shortcut.WFWorkflowActions.splice(index, 0, {
    WFWorkflowActionIdentifier: "is.workflow.actions.gettext",
    WFWorkflowActionParameters: {
      UUID: textUUID,
      CustomOutputName: "Setup Check Text",
      WFTextActionText: extensionInputTextToken([stringCoercion()]),
    },
  });
  // The legacy fallback guard passed a bare attachment. On Simulator 26.1
  // that imports as an empty "If Condition", unlike the earlier valid guard.
  const fallbackGuard = shortcut.WFWorkflowActions.find((action) =>
    action.WFWorkflowActionParameters.GroupingIdentifier === ids.inputTypeGroup &&
    action.WFWorkflowActionParameters.WFControlFlowMode === 0);
  if (!fallbackGuard) throw new Error("v3 fallback type guard is missing");
  fallbackGuard.WFWorkflowActionParameters.WFInput = {
    Type: "Variable",
    Variable: actionOutput(ids.inputType, "Type"),
  };
  shortcut.WFWorkflowName = IOS_LOCAL_CAPTURE_V3_SHORTCUT_NAME;
  return shortcut;
};

export const IOS_LOCAL_CAPTURE_V4_SHORTCUT_NAME = "Wafra Capture v4";

// iOS 27 keeps an automation inside the Shortcut that runs it, under
// WFWorkflowTriggers, and a shared Shortcut carries it: the recipient adds the
// Shortcut and turns its Automation switch on instead of building a personal
// automation by hand. The trigger is the guided one: any Message whose text
// contains a space, no Sender. Format read back from an iPhone 15 on iOS
// 27.0.1 (docs/ios-shortcut-spec.md). Apple writes its own WFTriggerUUID when
// the trigger is added on the phone, so the UUID is not part of the contract.
const v4MessageTrigger = () => ({
  WFTriggerIdentifier: "WFMessageTrigger",
  WFTriggerSerializedParameters: {
    WFMessageConditions: {
      Value: {
        WFActionParameterFilterPrefix: 1,
        WFActionParameterFilterTemplates: [
          { Operator: 1, Property: "Message", Removable: false, Values: { Text: " " } },
        ],
        WFContentPredicateBoundedDate: false,
      },
      WFSerializationType: "WFContentPredicateTableTemplate",
    },
  },
  WFTriggerUUID: "C17E0000-0000-4000-8000-000000002701",
});

// v4 is v3's action graph, byte for byte, plus the trigger. It records the
// same v3 setup proof, so no native change is needed to recognise it.
const createLocalCaptureV4Shortcut = () => {
  const shortcut = createLocalCaptureV3Shortcut();
  shortcut.WFWorkflowTriggers = [v4MessageTrigger()];
  shortcut.WFWorkflowName = IOS_LOCAL_CAPTURE_V4_SHORTCUT_NAME;
  return shortcut;
};

const withoutTriggerUuids = (triggers) => Array.isArray(triggers)
  ? triggers.map((trigger) => {
    const { WFTriggerUUID: _uuid, ...rest } = trigger ?? {};
    return rest;
  })
  : triggers;

const containsNull = (value) =>
  value === null ||
  (Array.isArray(value)
    ? value.some(containsNull)
    : typeof value === "object" && value !== null
      ? Object.values(value).some(containsNull)
      : false);

const verifyCaptureShortcutGraph = (candidate, expected) => {
  const fail = (detail) => {
    throw new Error(`artifact is not the exact Wafra Local Capture graph: ${detail}`);
  };
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    fail("root is not an object");
  }
  if (containsNull(candidate)) fail("Apple property lists cannot encode null");

  const actions = candidate.WFWorkflowActions;
  if (!Array.isArray(actions)) fail("WFWorkflowActions is missing");
  const forbiddenIdentifier = actions.find((action) =>
    [
      /downloadurl|openurl|url\.getcontents/i,
      /(?:^|\.)(?:file|folder)(?:\.|$)|(?:get|save|move|create|delete|append)file/i,
      /clipboard/i,
      /notification|showresult|quicklook|speak|alert|log|print/i,
      /runworkflow/i,
    ].some((pattern) => pattern.test(action?.WFWorkflowActionIdentifier ?? "")),
  );
  if (forbiddenIdentifier) {
    fail(`forbidden action ${forbiddenIdentifier.WFWorkflowActionIdentifier}`);
  }
  const serialized = JSON.stringify(candidate);
  if (/https?:\/\/|Bearer\s|Authorization/i.test(serialized)) {
    fail("network endpoint or credential literal is present");
  }
  if (!isDeepStrictEqual(candidate, expected)) {
    fail("semantic graph or dataflow changed");
  }
  return true;
};

export const verifyLocalCaptureShortcutGraph = (candidate) =>
  verifyCaptureShortcutGraph(candidate, createLocalCaptureShortcut());

export const verifyLocalCaptureV3ShortcutGraph = (candidate) =>
  verifyCaptureShortcutGraph(candidate, createLocalCaptureV3Shortcut());

/**
 * The exact v3 actions plus exactly one unfiltered Message trigger. Anything
 * else (a second trigger, a Sender, a keyword) is a different automation and
 * must be reviewed and signed as a new asset.
 */
export const verifyLocalCaptureV4ShortcutGraph = (candidate) => {
  const expected = createLocalCaptureV4Shortcut();
  const fail = (detail) => {
    throw new Error(`artifact is not the exact Wafra Capture v4 graph: ${detail}`);
  };
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) fail("root is not an object");
  if (!isDeepStrictEqual(withoutTriggerUuids(candidate.WFWorkflowTriggers),
    withoutTriggerUuids(expected.WFWorkflowTriggers))) {
    fail("the automation trigger changed");
  }
  const { WFWorkflowTriggers: _candidateTriggers, ...candidateRest } = candidate;
  const { WFWorkflowTriggers: _expectedTriggers, ...expectedRest } = expected;
  return verifyCaptureShortcutGraph(candidateRest, expectedRest);
};

export const buildLocalCaptureV4Shortcut = () => {
  const shortcut = createLocalCaptureV4Shortcut();
  verifyLocalCaptureV4ShortcutGraph(shortcut);
  return shortcut;
};

export const buildLocalCaptureShortcut = () => {
  const shortcut = createLocalCaptureShortcut();
  verifyLocalCaptureShortcutGraph(shortcut);
  return shortcut;
};

export const buildLocalCaptureV3Shortcut = () => {
  const shortcut = createLocalCaptureV3Shortcut();
  verifyLocalCaptureV3ShortcutGraph(shortcut);
  return shortcut;
};

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const v3 = process.argv.includes("--v3");
  const v4 = process.argv.includes("--v4");
  const outputPath = resolve(process.argv.slice(2).find(arg => arg !== "--v3" && arg !== "--v4")
    ?? (v4 ? "WafraCaptureV4.json" : v3 ? "WafraCaptureV3.json" : "WafraLocalCapture.json"));
  const shortcut = v4 ? buildLocalCaptureV4Shortcut()
    : v3 ? buildLocalCaptureV3Shortcut() : buildLocalCaptureShortcut();
  await writeFile(outputPath, `${JSON.stringify(shortcut, null, 2)}\n`, "utf8");
  console.log(outputPath);
}
