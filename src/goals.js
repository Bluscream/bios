/**
 * Whole goals: several settings that belong together, as one guide with restarts and checks in Windows.
 * A goal is defined once, with the keys that a setting has on every board (tools/link-keys.json); every board supplies its own settings.
 * Facts that are only true for one board are in its data.json, under "goals".
 *
 * @typedef {import('./guide.js').Firmware} Firmware
 * @typedef {import('./guide.js').Choice} Choice
 * @typedef {import('./guide.js').Step} Step
 * @typedef {{
 *   key: string, name: string, values?: string[], optional?: boolean, note?: () => string
 * }} Item values: the first one that the board knows is used, without any the reader chooses in the BIOS; optional: a board without it can still reach the goal
 * @typedef {{ set: Item[], missed?: () => string } | { boot: () => string[], missed?: () => string } | { look: () => string, notes: () => string[] }} Phase
 *   set: change these, save and restart; boot: start from the menu of drives; missed: what to do when the key was tapped too late, if it is not the usual advice; look: do something outside of the BIOS
 * @typedef {{ id: string, words: string, name: () => string, about: () => string, danger?: () => string, before?: () => string[], bitlocker?: boolean, first?: string, covers?: string[], phases: Phase[], undo: () => string }} Goal
 *   words: other names for the search; danger: the worst that can happen, said before anything else; bitlocker: true asks for its key although no setting of the goal is known for that, false leaves it to "before";
 *   first: another goal that some readers have to do before this one; covers: risk texts of the settings that "before" already says better
 * @typedef {{ choices: Choice[], missed?: () => string } | Exclude<Phase, { set: Item[] }>} Part
 */
import { decode, findValue, partSteps } from './guide.js';
import { t } from './i18n.js';

/** Settings after which BitLocker can ask for its recovery key. */
export const TOUCHES_BITLOCKER = ['tpm', 'tpmdevice', 'tpmclear', 'sb', 'sbmode', 'csm'];

const encrypted = () => t('Windows may have encrypted this PC on its own (BitLocker or device encryption). To check, search for **cmd** in the start menu, right-click **Command Prompt** and choose **Run as administrator**. Type **manage-bde -status C:** and press Enter. Does the line with the percent sign say 0? Then it is not encrypted.');
const bitlocker = () => [encrypted(), t('Is it encrypted? Then Windows can ask for the BitLocker recovery key after this. Save the key outside of this PC first; your Microsoft account may have it: **aka.ms/myrecoverykey**.'), t('With the key saved you can go on. To avoid the question, you can also pause the protection: type **manage-bde -protectors -disable C:** in the same window. It comes back on its own after a restart, so do this again before every restart of this guide.')];
const uefiName = () => t('Switch Windows from BIOS to UEFI');
const noStart = () => t('This can leave Windows unable to start. Read everything before you begin, and make a backup of your files on another drive.');
const asAdmin = () => t('Search for **cmd** in the start menu, right-click **Command Prompt** and choose **Run as administrator**. Use this window and not PowerShell.');
const legacy = () => t('Press **Windows + R**, type **msinfo32** and press Enter. The line **BIOS Mode** must say **UEFI**. Does it say **Legacy**? Then stop here: this Windows does not start any more once the BIOS is set to UEFI. Do the goal **{goal}** first.', { goal: uefiName() });
const blackScreen = () => t('Does the screen stay black afterwards? Plug the monitor into the socket on the board, if the processor has graphics, or borrow another graphics card. Clearing the CMOS does not always help here, because on some boards UEFI is the factory value.');
const oldParts = () => [t('Without CSM, very old graphics cards and other systems that were installed in the old mode do not start.'), blackScreen()];
const starts = () => t('Does Windows start as usual? Then go on. If not, go back into the BIOS and set the changed lines back to the old values.');
const secureLinux = () => t('Is Linux installed next to Windows? Not every Linux starts with Secure Boot. Look that up for yours first.');

/** @type {Item} */ const UEFI = { key: 'csm', name: 'CSM', values: ['uefi', '0'], optional: true };

/** @type {Goal[]} */
export const GOALS = [
  {
    id: 'gaming', words: 'rebar resizable bar xmp expo performance fps games memory ram speed',
    name: () => t('Faster games: Resizable BAR and XMP'),
    about: () => t('Resizable BAR lets the processor reach all of the graphics memory at once. XMP runs the memory at the speed it was sold for. Many games get faster from it, how much depends on the game.'),
    before: () => [legacy(), ...oldParts(), t('The graphics card and its driver must support Resizable BAR too, for example a GeForce RTX 30, a Radeon RX 6000, an Intel Arc or newer. With other cards you only gain from XMP.')],
    covers: ['bootmode'], first: 'uefi',
    phases: [
      { set: [UEFI, { key: '4g', name: 'Above 4G Decoding', values: ['1'], optional: true }, { key: 'rebar', name: 'Resizable BAR', values: ['1'] }] },
      { look: () => t('Let Windows start once.'), notes: () => [starts(), t('The memory gets a restart of its own. If something goes wrong, you then know which change it was.')] },
      { set: [{ key: 'xmp', name: 'XMP', values: ['1'] }] },
      { look: () => t('See in Windows whether it worked.'), notes: () => [
        t('Resizable BAR with NVIDIA: open the NVIDIA Control Panel and click **System Information** at the bottom left. **Resizable BAR** must say **Yes**. If it says **No**, install the newest driver. The card may also need new firmware from its maker.'),
        t('With a card from AMD or Intel, look in the program of its maker. AMD calls it **Smart Access Memory**.'),
        t('XMP: open the Task Manager (**Ctrl + Shift + Esc**), then **Performance** and **Memory**. **Speed** must be higher than before.'),
        t('Does the PC crash now, or do programs close by themselves? Then switch XMP off again.')] },
    ],
    undo: () => t('To undo it, set Resizable BAR and XMP back to **Disabled**.'),
  },
  {
    id: 'cpu', words: 'overclock overclocking oc processor turbo power limit pl1 pl2 speed',
    name: () => t('More processor speed within safe limits'),
    about: () => t('The processor may hold its turbo speed for longer when it is allowed to use more power. That only works as far as the cooler can carry the heat away. No voltage is changed here.'),
    before: () => [t('Which cooler do you have? The small one that came with the processor is a boxed cooler. Clean dust out of the cooler and check that all fans turn.'), t('Write down the old value, or take a photo of it.')],
    phases: [
      { set: [
        { key: 'turbo', name: 'Turbo Boost', values: ['1'] },
        { key: 'cooler', name: 'CPU Cooler Tuning', note: () => t('Does the line show a smaller cooler than you have? Then go up one step at a time and check the temperature in Windows each time. Never choose a bigger cooler than you have.') }] },
      { look: () => t('Check the temperature under load.'), notes: () => [
        t('Run something that keeps the processor busy for at least 15 minutes, and watch its temperature with a program such as HWiNFO.'),
        t('Intel names the highest temperature of each processor on its product page as **TJUNCTION**, for example 100 °C for the Core i9-10900K. The processor slows down when it gets there.'),
        t('Does it come close to that? Then the cooler is too weak for this limit: go back one step.'),
        t('Does it stay well below? Then you can open this guide again and try the next step.')] },
    ],
    undo: () => t('To undo it, set the cooler line back to the old value.'),
  },
  {
    id: 'anticheat', words: 'anti-cheat valorant vanguard faceit battlefield javelin windows 11 tpm secure boot ptt ftpm',
    name: () => t('TPM and Secure Boot for anti-cheat and Windows 11'),
    about: () => t('Some games only start with TPM 2.0 and Secure Boot, for example Valorant on Windows 11, Battlefield 6 and games on FACEIT. Some want even more, the help page of the game says what.'),
    before: () => [legacy(), ...oldParts(), secureLinux(), t('See first what is missing: **msinfo32** shows **Secure Boot State**, and **tpm.msc** (also with **Windows + R**) shows the TPM. If both are fine already, there is nothing to change.')],
    covers: ['bootmode', 'tpm', 'secureboot'], first: 'uefi',
    phases: [
      { set: [
        UEFI, { key: 'tpm', name: 'TPM', values: ['1'] },
        { key: 'tpmdevice', name: 'TPM Device Selection', values: ['ftpm'], optional: true, note: () => t('Is a TPM module plugged into the board, and does this line say **dTPM**? Then leave it as it is.') }] },
      { look: () => t('Let Windows start once.'), notes: () => [starts(), t('Secure Boot comes after this restart, because some boards only show it once CSM is off.')] },
      { set: [
        { key: 'sb', name: 'Secure Boot', values: ['1'], note: () => t('Does the BIOS refuse it, or does **System Mode** say **Setup**? Then its keys are missing. Set **Secure Boot Mode** to **Custom**, choose **Enroll all Factory Default keys** and save with F10. Open the BIOS again and go on with this step.') },
        { key: 'sbmode', name: 'Secure Boot Mode', values: ['standard'], optional: true, note: () => t('**Standard** loads the keys of the maker. Did you put in keys of your own, for example for Linux? Then leave it at **Custom**.') }] },
      { look: () => t('See in Windows whether it worked.'), notes: () => [
        t('**tpm.msc** must say that the TPM is ready for use, with **Specification Version** 2.0.'),
        t('**msinfo32** must say **BIOS Mode**: **UEFI** and **Secure Boot State**: **On**.'),
        t('Is Secure Boot still off, although the BIOS says **Enabled**? Then its keys are probably missing. Go back to the step for **Secure Boot**, it says how to load them.')] },
    ],
    undo: () => t('To undo it, switch Secure Boot off again. Leave the TPM on: Windows keeps keys in it.'),
  },
  {
    id: 'usbboot', words: 'usb stick boot menu f11 linux install windows live disable secure boot once',
    name: () => t('Start from a USB stick once'),
    about: () => t('For installing or trying out a system from a stick. The order of the drives stays as it is. Secure Boot is only switched off if the stick needs it, and comes back on at the end.'),
    before: () => [t('Try the stick with Secure Boot on first, the next step shows how. Sticks for Windows and for big Linux systems such as Ubuntu, Fedora and Debian are made for that. If it starts, you are done and change nothing.')],
    covers: ['secureboot'],
    phases: [
      { boot: () => [t('Does the stick start? Then you are done, close this guide.'), t('Does a message about Secure Boot, a "Security Violation" or an invalid signature come up? Then go on with the next step.')] },
      { set: [{ key: 'sb', name: 'Secure Boot', values: ['0'], note: () => t('Plug in the stick now. After saving, the PC restarts by itself, and the next step has to follow right away. Read it before you save.') }] },
      { missed: () => t('Did you just save the BIOS? Then the PC is restarting already: tap the key right away. If Windows comes up first, that does no harm. Just restart the PC.'), boot: () => [t('This choice counts for one start only.')] },
      { look: () => t('Finished with the stick? Then switch Secure Boot on again.'), notes: () => [t('Was Secure Boot off before you started? Then you are done, close this guide.'), t('Pull the stick out first. The next steps show the way.'), t('Did you install a system that does not start with Secure Boot? Then Secure Boot has to stay off for it. Windows 11 and some games want it on.')] },
      { set: [{ key: 'sb', name: 'Secure Boot', values: ['1'] }] },
      { look: () => t('See in Windows whether it worked.'), notes: () => [t('Press **Windows + R**, type **msinfo32** and press Enter. **Secure Boot State** must say **On**.')] },
    ],
    undo: () => t('Secure Boot is on again. Nothing else was changed.'),
  },
  {
    id: 'uefi', words: 'bios legacy csm mbr gpt mbr2gpt convert uefi mode windows 11',
    name: uefiName,
    about: () => t('A Windows that was installed in the old BIOS mode (Legacy) moves to UEFI and keeps its programs and files. Secure Boot, Resizable BAR and Windows 11 need UEFI.'),
    danger: noStart,
    before: () => [
      t('Press **Windows + R**, type **msinfo32** and press Enter. Does the line **BIOS Mode** say **UEFI**? Then there is nothing to do, close this guide. It is only for **Legacy**.'),
      encrypted(),
      t('Is it encrypted? Save the BitLocker recovery key outside of this PC first; your Microsoft account may have it: **aka.ms/myrecoverykey**. Then type **manage-bde -off C:** in the same window. Wait until the first command shows 0 percent, which can take hours. You switch the encryption on again at the end.'),
      t('Open **Settings**, **System**, **About**. Does **System type** name a 32-bit operating system? Then stop here: that Windows would not start any more after this.'),
      t('This works for the disk that Windows 10 or 11 starts from. It may have at most three primary partitions and no logical ones. The first step checks that without changing anything.'),
      t('Other systems on this PC that were installed in the old mode, and very old graphics cards, do not start without CSM. Find out before you convert whether your card supports UEFI, because there is no simple way back.'),
      blackScreen()],
    bitlocker: false, covers: ['bootmode'],
    phases: [
      { look: () => t('Check in Windows whether the disk can be converted.'), notes: () => [asAdmin(), t('Type **mbr2gpt /validate /allowFullOS** and press Enter.'), t('It must say **Validation completed successfully**. Does it show an error? Then stop here. Nothing was changed, and Windows starts as before.')] },
      { look: () => t('Convert the disk.'), notes: () => [t('In the same window, type **mbr2gpt /convert /allowFullOS** and press Enter. This can not be undone.'), t('It must say **Conversion completed successfully**. If not, do not change the BIOS.'), t('From now on this Windows only starts in UEFI mode. So go straight into the BIOS at the next restart, as the next steps show.')] },
      { missed: () => t('Did you miss the key? Then an error comes up instead of Windows, for example that no boot device was found. That is expected here. Press **Ctrl + Alt + Del**, or switch the PC off and on, and tap the key again.'), set: [{ key: 'csm', name: 'CSM', values: ['uefi', '0'] }] },
      { look: () => t('Let Windows start once.'), notes: () => [
        t('Does it start? Then go on.'),
        t('It does not start? Switching CSM on again does not help any more, because the converted disk only starts in UEFI mode. Look in the BIOS whether UEFI is really set, and whether **Windows Boot Manager** is the first entry in the boot order.'),
        t('Still nothing? Start from a USB stick with the Windows setup, choose **Repair your computer**, then **Troubleshoot** and **Startup Repair**. If that fails too, you need your backup.')] },
      { look: () => t('See in Windows whether it worked.'), notes: () => [t('**msinfo32** must say **BIOS Mode**: **UEFI**.'), t('The conversion can switch off the repair tools of Windows. Open the Command Prompt as administrator again and type **reagentc /enable**. An error here does not stop Windows from starting.'), t('Did you switch the encryption off? Switch it on again now and save the new recovery key. The page is called **Manage BitLocker**; Windows Home has **Device encryption** in the Settings instead.')] },
    ],
    undo: () => t('There is no simple way back: it takes a copy of the whole disk from before, or a new installation.'),
  },
  {
    id: 'ahci', words: 'ide ahci acpi raid rst sata mode disk drive ssd storage controller',
    name: () => t('Switch disks from IDE or RAID to AHCI'),
    about: () => t('AHCI is the normal mode for single SATA disks and SSDs (not to be mixed up with ACPI, which is about saving power). IDE is only offered by older boards.'),
    danger: noStart,
    before: () => [
      t('Look first: open the **Device Manager**, then **IDE ATA/ATAPI controllers**. Is a **Standard SATA AHCI Controller** there? Then the disks already use AHCI and there is nothing to do.'),
      t('Do several disks work together as a RAID? Then do not go on: you can lose access to everything on them. Not sure? Right-click the start button and open **Disk Management**. If it shows fewer disks than are built in, they probably work together.'),
      t('Do you use Intel Optane memory? Switch it off in the Intel program for it first, and restart the PC. Only then change the BIOS, or Windows may not start any more.'),
      t('Safe mode comes up once on the way, and the PIN often does not work there. So try your password now: press **Windows + L** and sign in with the password instead of the PIN. Does that not work? Then do not go on.'),
      t('Does Windows not offer the password? Open **Settings**, **Accounts**, **Sign-in options** and switch off the line that only allows Windows Hello. Then try again.')],
    bitlocker: true, covers: ['disk'],
    phases: [
      { look: () => t('Prepare Windows first, before you change the BIOS.'), notes: () => [
        t('Windows has to start once in safe mode, because it loads the driver for AHCI there. Without that it stops with an error.'),
        t('Open this guide on a phone too, or write down the commands of this step and of the one after the BIOS. In safe mode this PC has no internet.'), asAdmin(),
        t('Type **bcdedit /set {current} safeboot minimal** and press Enter. It must say that the operation was successful. If not, stop here.')] },
      { set: [{ key: 'sata', name: 'SATA Mode', values: ['ahci'], note: () => t('Write down the old value first. You need it if Windows does not start.') }, { key: 'optane', name: 'M.2/Optane Genie', values: ['0'], optional: true }] },
      { look: () => t('Windows comes up in safe mode. Switch safe mode off again there.'), notes: () => [
        asAdmin(), t('Type **bcdedit /deletevalue {current} safeboot**, press Enter and restart the PC. Without this, Windows starts in safe mode every time.'),
        t('Can you not sign in? On the sign-in screen click the power button there, hold **Shift** and choose **Restart**. Then choose **Troubleshoot**, **Advanced options**, **Command Prompt**. Type **bcdedit /deletevalue {default} safeboot**, press Enter and restart the PC.'),
        t('Does that blue menu not come up? Hold the power button of the PC as soon as the Windows logo appears, until it is off. Do that twice. At the third start, Windows opens its repair page; choose **Advanced options** there.'),
        t('Windows does not come up at all? Go back into the BIOS and set the changed lines back to the old values. Then Windows starts in safe mode as before, and the same command switches that off.')] },
      { look: () => t('See in Windows whether it worked.'), notes: () => [t('Windows starts normally, and the **Device Manager** shows a **Standard SATA AHCI Controller** under **IDE ATA/ATAPI controllers**. Another name with AHCI in it, from the maker of the chipset, is fine too.')] },
    ],
    undo: () => t('To undo it, prepare Windows in the same way again before you set the line back to the old value.'),
  },
  {
    id: 'wake', words: 'wol wake on lan network remote magic packet',
    name: () => t('Wake the PC over the network'),
    about: () => t('Another device in the same network can then switch the PC on (Wake-on-LAN). The PC has to be connected with a cable.'),
    phases: [
      { set: [
        { key: 'erp', name: 'ErP', values: ['0'], optional: true, note: () => t('With ErP on, the network socket gets no power while the PC is off.') },
        { key: 'wakeby', name: 'Wake Up Event By', values: ['bios'], optional: true },
        { key: 'wakepcie', name: 'Wake on LAN', values: ['1'] }, { key: 'wakelan', name: 'Resume By Intel Onboard LAN', values: ['1'], optional: true }] },
      { look: () => t('Now allow it in Windows and try it.'), notes: () => [
        t('Open the **Device Manager**, then **Network adapters**, and double-click your adapter. Under **Power Management**, allow it to wake the computer. Under **Advanced**, switch **Wake on Magic Packet** on, if it is there.'),
        t('Put the PC to sleep and send it a "magic packet" from a phone or another PC, with any Wake-on-LAN program. It needs the MAC address of the adapter; **ipconfig /all** shows it as **Physical Address**.'),
        t('Windows promises this only from sleep and hibernation. After a normal shutdown it depends on the board; then switch off **fast startup** in the **Power Options** of the Control Panel.')] },
    ],
    undo: () => t('To undo it, set the lines for waking over the network back to **Disabled**, and the other lines back to what they showed before.'),
  },
  {
    id: 'vm', words: 'virtualization virtualisation wsl hyper-v virtualbox vmware docker emulator vt-x svm',
    name: () => t('Virtual machines, WSL 2 and Docker'),
    about: () => t('These programs need the virtualization of the processor. Without it they stop with an error or run very slowly.'),
    before: () => [t('Look first: open the Task Manager (**Ctrl + Shift + Esc**), then **Performance** and **CPU**. If **Virtualization** says **Enabled** there, the BIOS is fine already.')],
    phases: [
      { set: [{ key: 'vtx', name: 'Virtualization (VT-x, SVM)', values: ['1'] }] },
      { look: () => t('See in Windows whether it worked.'), notes: () => [
        t('Task Manager, **Performance**, **CPU**: **Virtualization** must say **Enabled**.'),
        t('For WSL 2, Windows also needs a feature: search for **Turn Windows features on or off** and tick **Virtual Machine Platform**. Then restart.')] },
    ],
    undo: () => t('To undo it, set the line back to **Disabled**.'),
  },
];

/** The goal a link asks for. A goal stands alone: other settings in the same link are left out. @param {string} hash @returns {{ goal: Goal | undefined, input: string } | null} null when the link has no goal */
export function readGoal(hash) {
  const part = hash.replace(/^#/, '').split('&').find((p) => /^goal=/i.test(p));
  if (part === undefined) return null;
  const input = decode(part.slice(5)).slice(0, 40);
  return { goal: GOALS.find((g) => g.id === input.trim().toLowerCase()), input };
}

/** @param {Goal} goal */
export const goalLink = (goal) => `#goal=${goal.id}`;

/** Goals for a search, all of them without one. @param {string} query */
export function searchGoals(query) {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  return GOALS.filter((g) => { const all = `${g.name()} ${g.words} ${g.id}`.toLowerCase(); return words.every((w) => all.includes(w)); });
}

/** What a goal means on one board. @param {Firmware} fw @param {Goal} goal @returns {{ parts: Part[], missing: Item[] }} missing: settings without which the board can not reach the goal */
export function onBoard(fw, goal) {
  /** @type {Item[]} */ const missing = [];
  /** @type {Part[]} */ const parts = [];
  for (const phase of goal.phases) {
    if (!('set' in phase)) { parts.push(phase); continue; }
    /** @type {Choice[]} */ const choices = [];
    for (const item of phase.set) {
      const setting = fw.settings.find((s) => s.key === item.key);
      const value = setting && item.values ? item.values.map((v) => findValue(setting, v)).find((v) => v !== null) ?? null : null;
      if (setting && (value !== null || !item.values)) choices.push({ setting, value, ...(item.note ? { note: item.note() } : {}) });
      else if (!item.optional) missing.push(item);
    }
    // a line that the BIOS locks because of another line of this goal needs no step
    parts.push({ ...(phase.missed ? { missed: phase.missed } : {}), choices: choices.filter(({ setting: { needs } }) => !needs || !choices.some((c) => c.setting.id === needs.id && c.value !== null && c.value !== needs.value)) });
  }
  return { parts, missing };
}

/** The whole guide for a goal. @param {Firmware} fw @param {Goal} goal @param {boolean} [byMenu] see buildGuide @returns {Step[]} */
export function buildGoal(fw, goal, byMenu = false) {
  const { parts } = onBoard(fw, goal);
  const all = parts.flatMap((p) => ('choices' in p ? p.choices : []));
  const names = [...new Set(all.map((c) => `**${c.setting.name}**`))];
  const risks = [...new Set(all.flatMap((c) => c.setting.risk ?? []))].filter((r) => !goal.covers?.includes(r)).map((r) => t(fw.risks[r] ?? r));
  const before = [...(goal.danger ? [goal.danger()] : []), ...(goal.bitlocker ?? all.some((c) => TOUCHES_BITLOCKER.includes(c.setting.key ?? '')) ? bitlocker() : []), ...(goal.before?.() ?? []), ...risks];
  /** @type {Step[]} */
  const steps = [{ kind: 'goal', text: goal.name(), notes: [goal.about(), ...(fw.goals?.[goal.id] ?? []).map((n) => t(n)), t('This guide goes through: {list}.', { list: names.join(', ') })], keys: [] }];
  const other = GOALS.find((g) => g.id === goal.first);
  if (before.length) steps.push({ kind: 'warn', text: t('Check this before you start.'), notes: before, keys: [], ...(other ? { link: { href: goalLink(other), text: other.name() } } : {}) });
  for (const part of parts) {
    if ('choices' in part) steps.push(...partSteps(fw, part.choices, byMenu, part.missed?.()));
    else if ('look' in part) steps.push({ kind: 'look', text: part.look(), notes: part.notes(), keys: [] });
    else {
      const key = fw.bootKey;
      steps.push({
        kind: 'bootmenu', keys: key ? [key] : [], notes: part.missed ? [part.missed()] : [],
        text: key ? t('Plug in the stick and restart the PC. As soon as the screen goes dark, tap **{key}** again and again until a list of drives comes up.', { key })
          : t('Plug in the stick, restart the PC and open the boot menu. The manual of the board names the key.'),
      });
      const { note, ...picture } = fw.bootMenu ?? {};
      steps.push({
        kind: 'bootpick', keys: ['↑↓', 'Enter'], ...picture, text: t('Choose your USB stick in the list and press Enter.'),
        notes: [t('Look for the name of your stick. The line usually starts with **UEFI:**. Is the stick there twice? Take the line with **UEFI**.'), ...(note ? [t(note)] : []), ...part.boot()],
      });
    }
  }
  steps.push({ kind: 'done', text: t('Done.'), keys: [], notes: [goal.undo(), t('The PC does not start any more? See "If the PC does not start any more" below.')] });
  return steps;
}
