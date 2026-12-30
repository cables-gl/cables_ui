/**
 * default ops for various shortcuts/operations/files/variables etc.
 */

import { Port } from "cables";

const defaultOpNames =
{
    "number": "Ops.Number.Number",
    "string": "Ops.String.String_v3",
    "array": "Ops.Array.Array_v3",
    "anim": "Ops.TimeLine.Anim",
    "fileInput": "Ops.String.File.FileInput_v2",
    "randomarray": "Ops.Array.RandomNumbersArray_v4",
    "defaultOpImage": "Ops.Gl.Texture_v3",
    "defaultOpAudio": "Ops.WebAudio.AudioBuffer_v3",
    "defaultOpVideo": "Ops.Gl.Textures.VideoTexture_v4",
    "defaultOpGltf": "Ops.Gl.GLTF.GltfScene_v5",
    "defaultOpJson": "Ops.Json.HttpRequest_v4",
    "defaultOpExr": "Ops.Gl.Textures.ExrTexture",
    "VarSetNumber": "Ops.Vars.VarSetNumber_v2",
    "VarTriggerNumber": "Ops.Vars.VarTriggerNumber",
    "VarGetNumber": "Ops.Vars.VarGetNumber_v2",
    "VarSetObject": "Ops.Vars.VarSetObject_v2",
    "VarTriggerObject": "Ops.Vars.VarTriggerObject",
    "VarGetObject": "Ops.Vars.VarGetObject_v2",
    "VarSetTexture": "Ops.Vars.VarSetTexture_v2",
    "VarGetTexture": "Ops.Vars.VarGetTexture_v2",
    "VarSetArray": "Ops.Vars.VarSetArray_v2",
    "VarTriggerArray": "Ops.Vars.VarTriggerArray",
    "VarGetArray": "Ops.Vars.VarGetArray_v2",
    "VarSetString": "Ops.Vars.VarSetString_v2",
    "VarTriggerString": "Ops.Vars.VarTriggerString",
    "VarGetString": "Ops.Vars.VarGetString",
    "VarSetTrigger": "Ops.Trigger.TriggerSend",
    "VarGetTrigger": "Ops.Trigger.TriggerReceive",
    "defaultFont": "Ops.Html.FontFile_v2",

    "TimelineConfig": "Ops.TimeLine.TimelineConfig",

    "incrementor": "Ops.Math.Incrementor",

    "performance": "Ops.Gl.Performance",

    "subPatch": "Ops.Ui.SubPatch",
    "subPatch2": "Ops.Ui.Subpatch2Template",
    "subPatchInput2": "Ops.Ui.SubPatchInput",
    "subPatchOutput2": "Ops.Ui.SubPatchOutput",

    "uiArea": "Ops.Ui.Area",
    "defaultOpSvg": "Ops.Gl.Textures.TextureSVG_v2",
    "defaultOpCss": "Ops.Html.CSS.CssFile",

    "defaultOpVizTexture": "Ops.Ui.VizTexture",

    "BoolToString": "Ops.Boolean.BoolToString",
    "NumberToString": "Ops.String.NumberToString_v2",

    "TriggerOnChangeString": "Ops.Trigger.TriggerOnChangeString_v2",
    "TriggerOnChangeArray": "Ops.Trigger.TriggerOnChangeArray_v2",
    "TriggerOnChangeNumber": "Ops.Number.TriggerOnChangeNumber_v2",
    "TriggerOnChangeObject": "Ops.Trigger.TriggerOnChangeObject_v2",

    "TriggerOnChangedTrue": "Ops.Boolean.TriggerChangedTrue",

    "SgUniform": "Ops.Extension.ShaderGraph.Glsl.UniformFloatVec",

    "TriggerNumber": "Ops.Trigger.TriggerNumber",
    "TriggerString": "Ops.Trigger.TriggerString",
    "triggerCounter": "Ops.Trigger.TriggerCounter",
    "IsTriggered": "Ops.Trigger.IsTriggered",

    "StringLength": "Ops.String.StringLength_v2",
    "parseFloat": "Ops.String.StringToNumber",
    "arrayLength": "Ops.Array.ArrayLength_v2",
    "StringToArray": "Ops.Array.StringToArray_v3",
    "arrayToString": "Ops.Array.ArrayToString_v3",
    "stringConcat": "Ops.String.Concat_v3",

    "VizArrayTable": "Ops.Ui.VizArrayTable_v2",
    "VizArrayGraph": "Ops.Ui.VizArrayGraph",
    "VizBool": "Ops.Ui.VizBool",
    "VizGraph": "Ops.Ui.VizGraph",
    "VizNumber": "Ops.Ui.VizNumber",
    "VizNumberBar": "Ops.Ui.VizNumberBar",
    "VizObject": "Ops.Ui.VizObject",
    "VizString": "Ops.Ui.VizString",
    "VizTexture": "Ops.Ui.VizTexture",
    "VizImage": "Ops.Ui.VizImageEle",
    // "InfoElement": "Ops.Html.ElementInfo",
    "InfoGeometry": "Ops.Graphics.Geometry.GeometryInfo",
    "InfoShader": "Ops.Gl.Shader.ShaderInfo",
    "VizLogger": "Ops.Ui.VizLogger",
    "vizTrigger": "Ops.Ui.VizTrigger",
    "VizTextureTable": "Ops.Ui.VizTextureTable",
    "VizAudioSpectrum": "Ops.Ui.VizAudioSpectrum",
    "VizAudioWaveform": "Ops.Ui.VizAudioWaveform",

    "stringEditor": "Ops.String.StringEditor",
    "sequence": "Ops.Trigger.Sequence",
    "divElement": "Ops.Html.Elements.Element_v2",
    "customShader": "Ops.Gl.Shader.CustomShader_v2",
    "animInfo": "Ops.TimeLine.AnimInfo",

    "GreaterThan": "Ops.Math.Compare.GreaterThan",
    "LessThan": "Ops.Math.Compare.LessThan",
    "Sum": "Ops.Math.Sum",
    "Subtract": "Ops.Math.Subtract",
    "Divide": "Ops.Math.Divide",
    "Multiply": "Ops.Math.Multiply",
    "Equals": "Ops.Math.Compare.Equals",
    "EqualsString": "Ops.String.StringEquals_v2",
    "Modulo": "Ops.Math.Modulo",
    "ArraySum": "Ops.Array.ArraySum",
    "ArraySubtract": "Ops.Array.ArraySubtract",
    "ArrayDivide": "Ops.Array.ArrayDivide",
    "ArrayMultiply": "Ops.Array.Math.ArrayMultiply",
    "parseObject": "Ops.Json.ParseObject_v2",

    "textureGradient": "Ops.Gl.GradientTexture_v2",
    "textureNoise": "Ops.Gl.Textures.NoiseTexture",
    "textureColor": "Ops.Gl.Textures.ColorTexture",

    "rerouteNumber": "Ops.Ui.Routing.RouteNumber",
    "rerouteString": "Ops.Ui.Routing.RouteString",
    "rerouteArray": "Ops.Ui.Routing.RouteArray",
    "rerouteObject": "Ops.Ui.Routing.RouteObject",
    "rerouteTrigger": "Ops.Ui.Routing.RouteTrigger",

    "ArrayGetArray": "Ops.Array.ArrayGetArray",
    "ArrayGetNumber": "Ops.Array.ArrayGetNumber",
    "ArrayGetObject": "Ops.Array.ArrayGetObject",
    "ArrayGetString": "Ops.Array.ArrayGetString_v2",
    "ObjectGetArray": "Ops.Json.ObjectGetArray_v2",
    "ObjectGetNumber": "Ops.Json.ObjectGetNumber_v2",
    "ObjectGetObject": "Ops.Json.ObjectGetObject_v2",
    "ObjectGetString": "Ops.Json.ObjectGetString_v2",

    "ArrayGetArrayByPath": "Ops.Data.JsonPath.ArrayGetArrayByPath",
    "ArrayGetArrayValuesByPath": "Ops.Data.JsonPath.ArrayGetArrayValuesByPath",
    "ArrayGetNumberByPath": "Ops.Data.JsonPath.ArrayGetNumberByPath",
    "ArrayGetObjectByPath": "Ops.Data.JsonPath.ArrayGetObjectByPath",
    "ArrayGetStringByPath": "Ops.Data.JsonPath.ArrayGetStringByPath_v2",
    "ObjectGetArrayByPath": "Ops.Data.JsonPath.ObjectGetArrayByPath",
    "ObjectGetArrayValuesByPath": "Ops.Data.JsonPath.ObjectGetArrayValuesByPath",
    "ObjectGetNumberByPath": "Ops.Data.JsonPath.ObjectGetNumberByPath",
    "ObjectGetObjectByPath": "Ops.Data.JsonPath.ObjectGetObjectByPath",
    "ObjectGetStringByPath": "Ops.Data.JsonPath.ObjectGetStringByPath_v2",
    "MidiNote": "Ops.Devices.Midi.MidiNote",
    "MidiCC": "Ops.Devices.Midi.MidiCC_v3",
    "MidiNRPN": "Ops.Devices.Midi.MidiNRPN",

    "HttpRequest": "Ops.Json.HttpRequest_v4",
    "glMainloop": "Ops.Gl.MainLoop_v2"

};

/**
 * default ops structure for assets, ports, math operations etc.
 */
const defaultOps = {
    "newOpNameSuggestion": "MyAwesomeOpName",
    "defaultOpNames": defaultOpNames,
    "prefixes": {
        "op": "Ops.",
        "patchOp": "Ops.Patch.P",
        "userOp": "Ops.User.",
        "teamOp": "Ops.Team.",
        "extensionOp": "Ops.Extension.",
        "standaloneOp": "Ops.Local.",
        "webgpu": "Ops.Extension.WebGpu",
        "webgl": "Ops.Gl."
    },
    "converterOps":
    [
        {
            "typeFrom": Port.TYPE_NUMBER,
            "typeTo": Port.TYPE_STRING,
            "op": defaultOpNames.NumberToString,
            "portIn": "Number",
            "portOut": "Result"
        },
        {
            "typeFrom": Port.TYPE_STRING,
            "typeTo": Port.TYPE_OBJECT,
            "op": defaultOpNames.parseObject,
            "portIn": "JSON String",
            "portOut": "Result"
        },
        {
            "typeFrom": Port.TYPE_NUMBER,
            "typeTo": Port.TYPE_STRING,
            "op": defaultOpNames.BoolToString,
            "portIn": "Boolean",
            "portOut": "String"
        },

        {
            "typeFrom": Port.TYPE_NUMBER,
            "typeTo": Port.TYPE_TRIGGER,
            "op": defaultOpNames.TriggerOnChangeNumber,
            "portIn": "Value",
            "portOut": "Next"
        },
        {
            "typeFrom": Port.TYPE_STRING,
            "typeTo": Port.TYPE_TRIGGER,
            "op": defaultOpNames.TriggerOnChangeString,
            "portIn": "String",
            "portOut": "Changed"
        },
        {
            "typeFrom": Port.TYPE_ARRAY,
            "typeTo": Port.TYPE_TRIGGER,
            "op": defaultOpNames.TriggerOnChangeArray,
            "portIn": "String",
            "portOut": "Changed"
        },
        {
            "typeFrom": Port.TYPE_TRIGGER,
            "typeTo": Port.TYPE_STRING,
            "op": defaultOpNames.TriggerString,
            "portIn": "Trigger",
            "portOut": "Result"
        },
        {
            "typeFrom": Port.TYPE_TRIGGER,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.TriggerNumber,
            "portIn": "Set",
            "portOut": "Out Value"
        },
        {
            "typeFrom": Port.TYPE_NUMBER,
            "typeTo": Port.TYPE_TRIGGER,
            "op": defaultOpNames.TriggerOnChangedTrue,
            "portIn": "Value",
            "portOut": "Next"
        },
        {
            "typeFrom": Port.TYPE_STRING,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.parseFloat,
            "portIn": "String",
            "portOut": "Number"
        },
        {
            "typeFrom": Port.TYPE_STRING,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.StringLength,
            "portIn": "String",
            "portOut": "Result"
        },
        {
            "typeFrom": Port.TYPE_ARRAY,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.arrayLength,
            "portIn": "array",
            "portOut": "length"
        },
        {
            "typeFrom": Port.TYPE_STRING,
            "typeTo": Port.TYPE_ARRAY,
            "op": defaultOpNames.StringToArray,

            "portIn": "text",
            "portOut": "array"
        },
        {
            "typeFrom": Port.TYPE_ARRAY,
            "typeTo": Port.TYPE_STRING,
            "op": defaultOpNames.arrayToString,
            "portIn": "Array",
            "portOut": "Result"
        },
        {
            "typeFrom": Port.TYPE_TRIGGER,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.triggerCounter,
            "portIn": "exe",
            "portOut": "timesTriggered"
        },
        {
            "typeFrom": Port.TYPE_TRIGGER,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.IsTriggered,
            "portIn": "Trigger",
            "portOut": "Was Triggered"
        },
        {
            "typeFrom": Port.TYPE_TRIGGER,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.incrementor,
            "portIn": "Increment",
            "portOut": "Value"
        },
        {
            "typeFrom": Port.TYPE_OBJECT,
            "typeTo": Port.TYPE_NUMBER,
            "op": defaultOpNames.ObjectGetNumber,
            "portIn": "Data",
            "portOut": "Result"
        },
        {
            "typeFrom": Port.TYPE_OBJECT,
            "typeTo": Port.TYPE_STRING,
            "op": defaultOpNames.ObjectGetString,
            "portIn": "data",
            "portOut": "result"
        },
        {
            "typeFrom": Port.TYPE_OBJECT,
            "typeTo": Port.TYPE_TRIGGER,
            "op": defaultOpNames.TriggerOnChangeObject,
            "portIn": "Object",
            "portOut": "Changed"
        },
        {
            "typeFrom": Port.TYPE_NUMBER,
            "typeTo": Port.TYPE_OBJECT,
            "typeToSg": true,
            "op": defaultOpNames.SgUniform,
            "portIn": "X",
            "portOut": "value"
        }

    ],
    "jsonPathOps": {
        "ArrayGetArray": { "opName": defaultOpNames.ArrayGetArray, "dataPort": "Array of Arrays", "keyPort": "Index" },
        "ArrayGetArrayValues": { "opName": defaultOpNames.ArrayGetArrayValuesByPath, "dataPort": "Array", "keyPort": "Path" },
        "ArrayGetNumber": { "opName": defaultOpNames.ArrayGetNumber, "dataPort": "array", "keyPort": "index" },
        "ArrayGetObject": { "opName": defaultOpNames.ArrayGetObject, "dataPort": "array", "keyPort": "index" },
        "ArrayGetString": { "opName": defaultOpNames.ArrayGetString, "dataPort": "array", "keyPort": "index" },

        "ObjectGetArray": { "opName": defaultOpNames.ObjectGetArray, "dataPort": "data", "keyPort": "key" },
        "ObjectGetArrayValues": { "opName": defaultOpNames.ObjectGetArrayValuesByPath, "dataPort": "Object", "keyPort": "Path" },
        "ObjectGetNumber": { "opName": defaultOpNames.ObjectGetNumber, "dataPort": "Data", "keyPort": "Key" },
        "ObjectGetObject": { "opName": defaultOpNames.ObjectGetObject, "dataPort": "Object", "keyPort": "Key" },
        "ObjectGetString": { "opName": defaultOpNames.ObjectGetString, "dataPort": "data", "keyPort": "Key" },

        "ArrayGetArrayByPath": { "opName": defaultOpNames.ArrayGetArrayByPath, "dataPort": "Array", "keyPort": "Path" },
        "ArrayGetArrayValuesByPath": { "opName": defaultOpNames.ArrayGetArrayValuesByPath, "dataPort": "Array", "keyPort": "Path" },
        "ArrayGetNumberByPath": { "opName": defaultOpNames.ArrayGetNumberByPath, "dataPort": "Array", "keyPort": "Path" },
        "ArrayGetObjectByPath": { "opName": defaultOpNames.ArrayGetObjectByPath, "dataPort": "Array", "keyPort": "Path" },
        "ArrayGetStringByPath": { "opName": defaultOpNames.ArrayGetStringByPath, "dataPort": "Array", "keyPort": "Path" },
        "ObjectGetArrayByPath": { "opName": defaultOpNames.ObjectGetArrayByPath, "dataPort": "Object", "keyPort": "Path" },
        "ObjectGetArrayValuesByPath": { "opName": defaultOpNames.ObjectGetArrayValuesByPath, "dataPort": "Object", "keyPort": "Path" },
        "ObjectGetNumberByPath": { "opName": defaultOpNames.ObjectGetNumberByPath, "dataPort": "Object", "keyPort": "Path" },
        "ObjectGetObjectByPath": { "opName": defaultOpNames.ObjectGetObjectByPath, "dataPort": "Object", "keyPort": "Path" },
        "ObjectGetStringByPath": { "opName": defaultOpNames.ObjectGetStringByPath, "dataPort": "Object", "keyPort": "Path" }
    },
    "hideInOpSelect":
    [
        "Ops.Ui.SubPatch",
        "Ops.Ui.Subpatch2Template",
        "Ops.Ui.SubPatchInput",
        "Ops.Ui.SubPatchOutput"
        // "Ops.Ui.PatchInput",
        // "Ops.Ui.PatchOutput"
    ],
    "defaultMathOps":
    {
        "default":
        {
            ">": defaultOpNames.GreaterThan,
            "<": defaultOpNames.LessThan,
            "+": defaultOpNames.Sum,
            "-": defaultOpNames.Subtract,
            "/": defaultOpNames.Divide,
            "*": defaultOpNames.Multiply,
            "=": defaultOpNames.Equals,
            "%": defaultOpNames.Modulo

        },
        "array":
        {
            "+": defaultOpNames.ArraySum,
            "-": defaultOpNames.ArraySubtract,
            "/": defaultOpNames.ArrayDivide,
            "*": defaultOpNames.ArrayMultiply
        },
        "string":
        {
            "+": defaultOpNames.stringConcat
        }
    }
};

export default defaultOps;
