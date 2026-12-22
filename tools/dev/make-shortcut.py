# Builds the two Apple Reminders shortcuts as unsigned XML plists:
#   python3 tools/dev/make-shortcut.py assets/shortcuts
#   → Add-Reminder.shortcut        (Atlas opens it: one reminder as JSON text, from the button)
#   → Atlas-to-Reminders.shortcut  (runs alone from an automation: pulls new Atlas reminders, no window)
# Sign on a Mac before importing: shortcuts sign --mode anyone --input <file> --output "<Name>.shortcut"
# Current Shortcuts keys (iOS 17+/macOS 14+): WFAlertEnabled "Alert"/"No Alert" (old WFCalendarItemAlert is ignored).
import plistlib, uuid, sys, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
cfg = open(os.path.join(ROOT, 'js/modules/config.js'), encoding='utf-8').read()
SUPABASE_URL = re.search(r"SUPABASE_URL = '([^']+)'", cfg).group(1)
PUBLIC_KEY = re.search(r"SUPABASE_KEY = '([^']+)'", cfg).group(1)  # the publishable key: public by design

U = lambda: str(uuid.uuid4()).upper()

def ref(src):
    # src: (uuid, name) for an action's output, or the name of a built-in variable ('Repeat Item')
    if isinstance(src, tuple): return {'OutputName': src[1], 'OutputUUID': src[0], 'Type': 'ActionOutput'}
    return {'Type': 'Variable', 'VariableName': src}

def att(src): return {'Value': ref(src), 'WFSerializationType': 'WFTextTokenAttachment'}

def tok(parts):
    s = ''; rng = {}
    for p in parts:
        if isinstance(p, str): s += p
        else: rng['{%d, 1}' % len(s)] = ref(p); s += '\ufffc'
    return {'Value': {'string': s, 'attachmentsByRange': rng}, 'WFSerializationType': 'WFTextTokenString'}

def dict_field(items):
    return {'Value': {'WFDictionaryFieldValueItems': [{'WFItemType': 0, 'WFKey': tok([k]), 'WFValue': tok(v if isinstance(v, list) else [v])} for k, v in items]},
            'WFSerializationType': 'WFDictionaryFieldValue'}

class Flow:
    def __init__(self): self.A = []
    def act(self, ident, params):
        self.A.append({'WFWorkflowActionIdentifier': ident, 'WFWorkflowActionParameters': params}); return len(self.A) - 1
    def values(self, src, keys):
        V = {}
        for k in keys:
            V[k] = U()
            self.act('is.workflow.actions.getvalueforkey', {'UUID': V[k], 'CustomOutputName': k, 'WFDictionaryKey': k, 'WFGetDictionaryValueType': 'Value', 'WFInput': att(src)})
        return V
    def if_has(self, V, var, then, other):
        g = U()
        self.act('is.workflow.actions.conditional', {'GroupingIdentifier': g, 'WFControlFlowMode': 0, 'WFCondition': 100, 'WFInput': {'Type': 'Variable', 'Variable': att((V[var], var))}})
        then()
        self.act('is.workflow.actions.conditional', {'GroupingIdentifier': g, 'WFControlFlowMode': 1})
        other()
        self.act('is.workflow.actions.conditional', {'GroupingIdentifier': g, 'WFControlFlowMode': 2, 'UUID': U()})
    def add(self, V, with_list, with_due, notes):
        p = {'UUID': U(), 'WFCalendarItemTitle': tok([(V['title'], 'title')]), 'WFCalendarItemNotes': tok(notes)}
        if with_list: p['WFCalendarItemCalendar'] = att((V['list'], 'list'))
        if with_due:
            p['WFAlertEnabled'] = 'Alert'; p['WFAlertTrigger'] = 'At Time'; p['WFAlertCustomTime'] = tok([(V['due'], 'due')])
        else:
            p['WFAlertEnabled'] = 'No Alert'
        self.act('is.workflow.actions.addnewreminder', p)
    def reminder(self, V, notes):
        self.if_has(V, 'list',
            lambda: self.if_has(V, 'due', lambda: self.add(V, True, True, notes), lambda: self.add(V, True, False, notes)),
            lambda: self.if_has(V, 'due', lambda: self.add(V, False, True, notes), lambda: self.add(V, False, False, notes)))

def workflow(actions, questions=(), has_input=True):
    return {
        'WFWorkflowActions': actions, 'WFWorkflowClientVersion': '2607.0.5',
        'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowHasOutputFallback': False, 'WFWorkflowHasShortcutInputVariables': has_input,
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': 4282601983, 'WFWorkflowIconGlyphNumber': 61440},
        'WFWorkflowImportQuestions': list(questions),
        'WFWorkflowInputContentItemClasses': ['WFStringContentItem'] if has_input else [],
        'WFWorkflowOutputContentItemClasses': [], 'WFWorkflowTypes': [], 'WFQuickActionSurfaces': [],
    }

def add_reminder():
    f = Flow(); D = U()
    f.act('is.workflow.actions.detect.dictionary', {'UUID': D, 'WFInput': {'Value': {'Type': 'ExtensionInput'}, 'WFSerializationType': 'WFTextTokenAttachment'}})
    V = f.values((D, 'Dictionary'), ['title', 'notes', 'due', 'list', 'priority', 'url'])
    f.reminder(V, [(V['notes'], 'notes'), '\n', (V['url'], 'url')])
    f.act('is.workflow.actions.notification', {'UUID': U(), 'WFNotificationActionTitle': 'Atlas', 'WFNotificationActionBody': 'Reminder added', 'WFNotificationActionSound': False})
    return workflow(f.A)

def atlas_to_reminders():
    f = Flow(); K = U(); G = U(); D = U(); R = U(); loop = U()
    f.act('is.workflow.actions.gettext', {'UUID': K, 'CustomOutputName': 'Atlas key', 'WFTextActionText': ''})
    f.act('is.workflow.actions.downloadurl', {
        'UUID': G, 'WFURL': f'{SUPABASE_URL}/rest/v1/rpc/atlas_apple_pull', 'WFHTTPMethod': 'POST', 'ShowHeaders': True,
        'WFHTTPHeaders': dict_field([('apikey', PUBLIC_KEY), ('Authorization', f'Bearer {PUBLIC_KEY}'), ('Content-Type', 'application/json')]),
        'WFHTTPBodyType': 'JSON', 'WFJSONValues': dict_field([('token', [(K, 'Atlas key')])]),
    })
    f.act('is.workflow.actions.detect.dictionary', {'UUID': D, 'WFInput': att((G, 'Contents of URL'))})
    f.act('is.workflow.actions.getvalueforkey', {'UUID': R, 'CustomOutputName': 'reminders', 'WFDictionaryKey': 'reminders', 'WFGetDictionaryValueType': 'Value', 'WFInput': att((D, 'Dictionary'))})
    f.act('is.workflow.actions.repeat.each', {'GroupingIdentifier': loop, 'WFControlFlowMode': 0, 'WFInput': att((R, 'reminders'))})
    V = f.values('Repeat Item', ['title', 'notes', 'due', 'list'])
    f.reminder(V, [(V['notes'], 'notes')])
    f.act('is.workflow.actions.repeat.each', {'GroupingIdentifier': loop, 'WFControlFlowMode': 2, 'UUID': U()})
    q = {'ActionIndex': 0, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '',
         'Text': 'Paste your Atlas key for Apple Reminders (Atlas → Settings → Apple Reminders → Copy the key).'}
    return workflow(f.A, [q], has_input=False)

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'assets/shortcuts')
    os.makedirs(out, exist_ok=True)
    for name, wf in [('Add-Reminder.shortcut', add_reminder()), ('Atlas-to-Reminders.shortcut', atlas_to_reminders())]:
        with open(os.path.join(out, name), 'wb') as fh: plistlib.dump(wf, fh, fmt=plistlib.FMT_XML)
        print(name, len(wf['WFWorkflowActions']), 'actions')
