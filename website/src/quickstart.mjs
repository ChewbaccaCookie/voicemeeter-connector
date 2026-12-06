import { StripProperties, Voicemeeter } from "voicemeeter-connector";

const vm = await Voicemeeter.init();
vm.connect();

try {
    await vm.setStripParameter(0, StripProperties.Gain, -10);
    console.log(vm.getStripParameter(0, StripProperties.Gain));
} finally {
    vm.disconnect();
}
