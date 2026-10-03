const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

console.log('--- EXEC SCRIPT ANALISE.CJS ---');
const filePath = path.resolve(process.cwd(), 'src/assets/jjj-e0287.xlsx');
console.log('Existe jjj-e0287.xlsx:', fs.existsSync(filePath));

if (fs.existsSync(filePath)) {
  const buf = fs.readFileSync(filePath);
  const wb = XLSX.read(buf, { type: 'buffer' });
  console.log('Nomes das abas:', wb.SheetNames);
  
  const relatorio = {
    sheets: wb.SheetNames,
    details: {}
  };

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    relatorio.details[sheetName] = {
      totalRows: rows.length,
      first30: rows.slice(0, 30),
      // sample from row 30 to 50
      rows30to50: rows.slice(30, 50),
    };
  }

  fs.writeFileSync(path.resolve(process.cwd(), 'src/services/temp_analise_financas.json'), JSON.stringify(relatorio, null, 2));
  console.log('Salvo com sucesso em src/services/temp_analise_financas.json!');
}
