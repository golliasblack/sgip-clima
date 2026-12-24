// Pontos do mapa. Para acrescentar uma cidade, copie uma linha: [nome, UF, latitude, longitude]
export const CAPITAIS = [
["Brasília","DF",-15.79,-47.88],["São Paulo","SP",-23.55,-46.63],["Rio de Janeiro","RJ",-22.91,-43.17],
["Belo Horizonte","MG",-19.92,-43.94],["Salvador","BA",-12.97,-38.50],["Manaus","AM",-3.12,-60.02],
["Porto Alegre","RS",-30.03,-51.23],["Curitiba","PR",-25.43,-49.27],["Fortaleza","CE",-3.73,-38.53],
["Belém","PA",-1.46,-48.50],["Recife","PE",-8.05,-34.88],["Cuiabá","MT",-15.60,-56.10],
["Campo Grande","MS",-20.44,-54.65],["Goiânia","GO",-16.69,-49.26],["Porto Velho","RO",-8.76,-63.90],
["Rio Branco","AC",-9.97,-67.81],["Palmas","TO",-10.18,-48.33],["São Luís","MA",-2.53,-44.30],
["Teresina","PI",-5.09,-42.80],["Boa Vista","RR",2.82,-60.67],["Macapá","AP",0.03,-51.07],
["Florianópolis","SC",-27.60,-48.55],["Vitória","ES",-20.32,-40.34],["Natal","RN",-5.79,-35.21],
["Aracaju","SE",-10.91,-37.07],["Maceió","AL",-9.67,-35.74],["João Pessoa","PB",-7.12,-34.86]
];
// Rede de demonstração vinda do SGIP (domain/entities.py): [id, nome, latitude, longitude]
export const SUBESTACOES = [
["SE-001","SE Itumbiara 500 kV",-18.4133,-49.2143],["SE-002","SE Brasília Norte 345 kV",-15.7219,-47.8973],
["SE-003","SE Goiânia Sul 500 kV",-16.8621,-49.3891],["SE-004","SE Furnas 500 kV",-20.6891,-46.3145],
["SE-005","SE São Paulo Oeste 750 kV",-23.5505,-46.6333],["SE-006","SE Resende 500 kV",-22.4688,-44.4497],
["SE-007","SE Cachoeira Paulista 500 kV",-22.6580,-45.0080],["SE-008","SE Adrianópolis 500 kV",-22.6840,-43.5120],
["SE-009","SE Angra Nuclear 500 kV",-23.0070,-44.4560]
];
// Linhas de demonstração: [origem, destino, kV, km, carga MW]. Carga e extensão são ilustrativas.
export const LINHAS = [["SE-001","SE-002",500,330,600],["SE-001","SE-003",500,175,700],["SE-003","SE-004",500,535,400],["SE-004","SE-006",500,280,650],["SE-002","SE-003",345,205,250],["SE-006","SE-005",500,255,700],["SE-007","SE-006",500,62,800],["SE-006","SE-008",500,100,900],["SE-009","SE-006",500,60,1000]];
export const REPO = "golliasblack/sgip-clima";
// Impressão digital (SHA-256) do e-mail master. Só este e-mail pode fazer o primeiro acesso.
export const MASTER = "6c63e783762de89563d1c40985691b2f0c1779a2faa3a0809969f6aa72a0bacd";
