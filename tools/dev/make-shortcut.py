# Builds assets/shortcuts/Add-Reminder.shortcut (unsigned): python3 tools/dev/make-shortcut.py assets/shortcuts/Add-Reminder.shortcut
# Sign it on a Mac before importing: shortcuts sign --mode anyone --input <file> --output "Add Reminder.shortcut"
import plistlib, uuid, sys
U = lambda: str(uuid.uuid4()).upper()
def att(uid, name): return {'Value': {'OutputName': name, 'OutputUUID': uid, 'Type': 'ActionOutput'}, 'WFSerializationType': 'WFTextTokenAttachment'}
def tok(parts):
    s = ''; rng = {}
    for p in parts:
        if isinstance(p, str): s += p
        else:
            rng['{%d, 1}' % len(s)] = {'OutputName': p[1], 'OutputUUID': p[0], 'Type': 'ActionOutput'}; s += '\ufffc'
    return {'Value': {'string': s, 'attachmentsByRange': rng}, 'WFSerializationType': 'WFTextTokenString'}
A = []
def act(ident, params): A.append({'WFWorkflowActionIdentifier': ident, 'WFWorkflowActionParameters': params})
D = U()
act('is.workflow.actions.detect.dictionary', {'UUID': D, 'WFInput': {'Value': {'Type': 'ExtensionInput'}, 'WFSerializationType': 'WFTextTokenAttachment'}})
V = {}
for k in ['title', 'notes', 'due', 'list', 'priority', 'url']:
    V[k] = U()
    act('is.workflow.actions.getvalueforkey', {'UUID': V[k], 'CustomOutputName': k, 'WFDictionaryKey': k, 'WFGetDictionaryValueType': 'Value', 'WFInput': att(D, 'Dictionary')})
def add(with_list, with_due):
    p = {'UUID': U(), 'WFCalendarItemTitle': tok([(V['title'], 'title')]),
         'WFCalendarItemNotes': tok([(V['notes'], 'notes'), '\n', (V['url'], 'url')])}
    if with_list: p['WFCalendarItemCalendar'] = {'Value': {'OutputName': 'list', 'OutputUUID': V['list'], 'Type': 'ActionOutput'}, 'WFSerializationType': 'WFTextTokenAttachment'}
    # Current Shortcuts (iOS 17+/macOS 14+): WFAlertEnabled "Alert"/"No Alert" (the old WFCalendarItemAlert is ignored).
    if with_due:
        p['WFAlertEnabled'] = 'Alert'; p['WFAlertTrigger'] = 'At Time'
        p['WFAlertCustomTime'] = tok([(V['due'], 'due')])
    else:
        p['WFAlertEnabled'] = 'No Alert'
    act('is.workflow.actions.addnewreminder', p)
def if_has(var, then, other):
    g = U()
    act('is.workflow.actions.conditional', {'GroupingIdentifier': g, 'WFControlFlowMode': 0, 'WFCondition': 100, 'WFInput': {'Type': 'Variable', 'Variable': att(V[var], var)}})
    then()
    act('is.workflow.actions.conditional', {'GroupingIdentifier': g, 'WFControlFlowMode': 1})
    other()
    act('is.workflow.actions.conditional', {'GroupingIdentifier': g, 'WFControlFlowMode': 2, 'UUID': U()})
if_has('list',
       lambda: if_has('due', lambda: add(True, True), lambda: add(True, False)),
       lambda: if_has('due', lambda: add(False, True), lambda: add(False, False)))
act('is.workflow.actions.notification', {'UUID': U(), 'WFNotificationActionTitle': 'Atlas', 'WFNotificationActionBody': 'Reminder added', 'WFNotificationActionSound': False})
wf = {
  'WFWorkflowActions': A,
  'WFWorkflowClientVersion': '2607.0.5',
  'WFWorkflowMinimumClientVersion': 900,
  'WFWorkflowMinimumClientVersionString': '900',
  'WFWorkflowHasOutputFallback': False,
  'WFWorkflowHasShortcutInputVariables': True,
  'WFWorkflowIcon': {'WFWorkflowIconStartColor': 4282601983, 'WFWorkflowIconGlyphNumber': 61440},
  'WFWorkflowImportQuestions': [],
  'WFWorkflowInputContentItemClasses': ['WFStringContentItem'],
  'WFWorkflowOutputContentItemClasses': [],
  'WFWorkflowTypes': [],
  'WFQuickActionSurfaces': [],
}
with open(sys.argv[1], 'wb') as f: plistlib.dump(wf, f, fmt=plistlib.FMT_XML)
print(len(A), 'actions')
