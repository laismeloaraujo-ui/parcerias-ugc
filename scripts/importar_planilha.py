"""Converte a planilha ACOMPANHAMENTO DE VALORES.xlsx em um backup JSON
que o app importa (Ajustes > Restaurar backup).

Uso:  python scripts/importar_planilha.py "caminho/da/planilha.xlsx" dados/importacao-planilha.json

Regras de conversão (nada é inventado; o que é dedução fica anotado em
"observacoes" e na lista "conferir" do arquivo gerado):
- FORMATO: PERMUTA/PRODUTO -> permuta; CACHÊ/CACHE/CHACHE -> paga;
  qualquer combinação (CACHÊ/PRODUTO, PRODUTO+CACHE...) -> híbrida.
  Se estava "permuta" mas tem cachê > 0, vira híbrida (anotado).
- DATA DO FECHAMENTO só com mês (JUL/AGO, SET, OUTUBRO) -> dia 1 do mês,
  marcada como aproximada. JUL/AGO fica em julho.
- STATUS (entrega) + STATUS PAGAMENTO -> um único status do app.
- Cachê com STATUS PAGAMENTO = FINALIZADO -> um recebimento no valor do cachê.
- Produto conta como recebido quando STATUS PAGAMENTO = FINALIZADO
  ou quando a entrega já foi feita (não dá para gravar sem o produto).
"""
import json, sys, uuid, datetime as dt
import openpyxl

BLOCOS = [  # (linha inicial, linha final, mês padrão, ano)
    (3, 40, 7, 2026),
    (45, 65, 9, 2026),
    (69, 102, 10, 2026),
    (107, 144, 11, 2026),
]
PLATAFORMAS = {
    'INSTAGRAM': 'Instagram', 'TIKTOK': 'TikTok', 'TIKTOK SHOP': 'TikTok Shop',
    'CONTY': 'Conty', 'NOOVID': 'Noovid', 'MIS': 'MIS', 'INSIGHT': 'Insight',
    'YOUGROUP': 'Yougroup', 'YOOU GROUP': 'Yougroup', 'YOOUGROUP': 'Yougroup',
    'INBAZ': 'Inbaz', 'INBAZZ': 'Inbaz', 'FORMULÁRIO': 'Formulário',
    'THE INSIDERS': 'The Insiders', 'SQUID': 'Squid', 'DIRETO': 'Direto',
    'PIKKO': 'Pikko', 'SEU INFLUENCER': 'Seu Influencer', 'SITE': 'Site',
    'FLIP': 'Flip', 'FUTURY': 'Futury', 'AMPLIFAME': 'Amplifame', 'AXIS': 'Axis',
    'NATHFLIX': 'Nathflix', 'ENXOVALY': 'Enxovaly',
}


def vazio(v):
    return v is None or (isinstance(v, str) and v.strip() in ('', '—', '-'))


def num(v):
    if vazio(v):
        return None
    return float(v) if isinstance(v, (int, float)) else float(str(v).replace(',', '.'))


def inteiro(v):
    n = num(v)
    return None if n is None else int(n)


def data_iso(v):
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    return None


def formato_de(raw):
    r = (raw or '').strip().upper()
    if not r:
        return None
    if '/' in r or '+' in r:
        return 'hibrida'
    if r in ('PERMUTA', 'PRODUTO'):
        return 'permuta'
    if r in ('CACHÊ', 'CACHE', 'CHACHE'):
        return 'paga'
    return None


def main(origem, destino):
    ws = openpyxl.load_workbook(origem, data_only=True)['UGC']
    parcerias, pagamentos, conferir, totais = [], [], [], []
    agora = dt.datetime.now().isoformat(timespec='seconds')

    for ini, fim, mes, ano in BLOCOS:
        soma_k = soma_l = 0.0
        for r in range(ini, fim + 1):
            c = lambda col: ws[f'{col}{r}'].value
            marca = c('B')
            if vazio(marca) or not vazio(c('A')):  # pula linhas de total
                continue
            marca = str(marca).strip()
            notas = []
            raw_fmt = c('C')
            formato = formato_de(raw_fmt)
            valor_prod = num(c('K'))
            cache = num(c('L'))
            soma_k += valor_prod or 0
            soma_l += cache or 0
            if formato == 'permuta' and (cache or 0) > 0:
                formato = 'hibrida'
                notas.append(f'Na planilha o formato era "{str(raw_fmt).strip()}", mas tem cachê de R$ {cache:.2f}; importado como híbrida.')
            if formato is None:
                notas.append('Formato em branco na planilha.')

            d = c('D')
            data_fech = data_iso(d)
            aproximada = None
            if data_fech is None:
                if isinstance(d, str) and '/' in d and d.strip()[:2].isdigit():
                    dia, m = d.strip().split('/')[:2]
                    data_fech = dt.date(ano, int(m), int(dia)).isoformat()
                else:
                    data_fech = dt.date(ano, mes, 1).isoformat()
                    aproximada = str(d).strip() if not vazio(d) else 'sem data'
                    notas.append(f'Data de fechamento aproximada (planilha: {aproximada}).')

            plat_raw = '' if vazio(c('E')) else str(c('E')).strip()
            plataforma = PLATAFORMAS.get(plat_raw.upper(), plat_raw.title() if plat_raw else None)

            st_entrega = '' if vazio(c('P')) else str(c('P')).strip().upper()
            st_pag = '' if vazio(c('O')) else str(c('O')).strip().upper()
            entregue = st_entrega == 'FINALIZADO'
            tem_cache = formato in ('paga', 'hibrida') and (cache or 0) > 0
            tem_produto = formato in ('permuta', 'hibrida')
            dinheiro_recebido = tem_cache and st_pag == 'FINALIZADO'
            produto_recebido = tem_produto and (st_pag == 'FINALIZADO' or entregue)
            if tem_produto and produto_recebido and st_pag != 'FINALIZADO':
                notas.append('Produto marcado como recebido porque a entrega já foi feita.')

            if entregue:
                status = 'Aguardando pagamento' if (tem_cache and not dinheiro_recebido) else 'Finalizada'
            elif tem_produto:
                status = 'Produto recebido' if produto_recebido else 'Aguardando produto'
            else:
                status = 'Fechada'
            if not st_entrega:
                notas.append('Status de entrega em branco na planilha.')

            j = data_iso(c('J'))
            i = data_iso(c('I'))
            n = data_iso(c('N'))
            rec = str(c('M')).strip().lower() if not vazio(c('M')) else None
            pid = str(uuid.uuid4())
            p = {
                'id': pid, 'user_id': None, 'marca': marca, 'formato': formato,
                'data_fechamento': data_fech, 'data_aproximada': aproximada,
                'plataforma': plataforma,
                'qtd_videos': inteiro(c('F')), 'qtd_stories': inteiro(c('G')), 'qtd_fotos': inteiro(c('H')),
                'produto_prevista': None if produto_recebido else i,
                'produto_efetiva': i if produto_recebido else None,
                'produto_recebido': bool(produto_recebido),
                'entrega_prevista': None if entregue else j,
                'entrega_efetiva': j if entregue else None,
                'pagamento_previsto': None if dinheiro_recebido else n,
                'valor_produto': valor_prod, 'cache_contratado': cache,
                'recorrencia': rec if rec in ('novo', 'recorrente') else None,
                'status': status, 'cupom': None if vazio(c('Q')) else str(c('Q')).strip(),
                'link': None,
                'observacoes': ' '.join(notas) or None,
                'origem': f'Planilha, aba UGC, linha {r} (STATUS={st_entrega or "vazio"}, STATUS PAGAMENTO={st_pag or "vazio"})',
                'created_at': agora, 'updated_at': agora,
            }
            parcerias.append(p)
            if dinheiro_recebido:
                pagamentos.append({
                    'id': str(uuid.uuid4()), 'user_id': None, 'parceria_id': pid,
                    'valor': cache, 'data': n,
                    'observacao': 'Importado da planilha (pago). Data do pagamento não informada.' if not n else 'Importado da planilha (pago).',
                    'created_at': agora,
                })
            if notas:
                conferir.append({'linha': r, 'marca': marca, 'notas': notas})
        totais.append({'linhas': f'{ini}-{fim}', 'soma_valor_produto': round(soma_k, 2), 'soma_cache': round(soma_l, 2)})

    out = {
        'app': 'gestao-ugc', 'versao': 1, 'exportado_em': agora,
        'parcerias': parcerias, 'pagamentos': pagamentos,
        'conferir': conferir, 'totais_por_bloco': totais,
    }
    with open(destino, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f'{len(parcerias)} parcerias, {len(pagamentos)} recebimentos, {len(conferir)} para conferir')
    for t in totais:
        print(t)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
