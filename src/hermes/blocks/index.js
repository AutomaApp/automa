export default function getHermesBlocks() {
  return {
    'hermes-download-context': {
      name: 'Pasta de downloads HERMES',
      description: 'Define a pasta para downloads do bloco Salvar arquivos',
      icon: 'riDownloadLine',
      component: 'BlockBasic',
      editComponent: 'EditHermesDownloadContext',
      category: 'general',
      inputs: 1,
      outputs: 1,
      allowedInputs: true,
      maxConnection: 1,
      refDataKeys: ['baseFolder', 'groupFolder', 'filenamePrefix'],
      data: {
        disableBlock: false,
        action: 'set',
        baseFolder: '',
        groupFolder: '',
        filenamePrefix: '',
        conflictAction: 'uniquify',
      },
    },
  };
}
