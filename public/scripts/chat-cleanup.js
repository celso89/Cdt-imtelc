'use strict';

require('../lib/db').init().then(() => {
  console.log('Limpeza de anexos do bate-papo concluída.');
}, error => {
  console.error('Falha na limpeza de anexos do bate-papo:', error.message);
  process.exitCode = 1;
});
