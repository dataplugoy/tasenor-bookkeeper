import '../support/commands'
import 'cypress-xpath'
import 'cypress-real-events'

const SELECTED_ACCOUNT = '//*[contains(@class, "TransactionDetails")][contains(@class, "account")][contains(@class, "sub-selected")]'
const SELECTED_NAME = '//td[contains(@class, "sub-selected")][contains(., "Asset value change:")]'
const SELECTED_TICKER = '//tr[./td[contains(., "Asset value change:")]]/td[3][contains(@class, "sub-selected")]'

/**
 * Get an API token of the test user.
 */
function withToken(fn: (apiUrl: string, token: string, db: string) => void) {
  const apiUrl = Cypress.expose('API_URL')
  cy.fixture('ci.json').then((config) => {
    cy.request('POST', `${apiUrl}/auth`, { user: config.USER, password: config.PASSWORD }).then((auth) => {
      fn(apiUrl, auth.body.token, config.TEST_DATABASE)
    })
  })
}

describe('Asset names', () => {
  it('Ask the name of a new ticker on a stock change and show names from the ticker lists', () => {

    cy.fixture('ci.json').then((config) => {
      cy.userLogin()
      cy.language('en')

      cy.goto('⌂')
      cy.list(config.TEST_DATABASE).click()
      cy.selectPeriod(`${config.YEAR}-01-01`, `${config.YEAR}-12-31`)
      cy.selectBalance('1900')

      // Add a stock change to the first line and move to it.
      cy.selectNamedTx('Deposit of the company capital')
      cy.realPress('ArrowDown')
      cy.xpath(SELECTED_ACCOUNT).should('exist')
      cy.realPress(['Control', 'n'])
      cy.contains('Asset value change:').should('exist')
      cy.realPress('ArrowDown')
      cy.realPress('ArrowDown')
      cy.xpath(SELECTED_NAME).should('exist')

      // A ticker without a name opens the name editor right away.
      cy.realPress('ArrowRight')
      cy.xpath(SELECTED_TICKER).should('exist')
      cy.editTransactionCell('ZZTEST')
      cy.xpath(SELECTED_NAME).find('input').should('exist')
      cy.realType('Test Asset Oy')
      cy.realPress('Enter')
      cy.contains('td', 'Test Asset Oy').should('exist')

      withToken((apiUrl, token, db) => {
        cy.request({ url: `${apiUrl}/db/${db}/asset`, headers: { Authorization: `Bearer ${token}` } }).then((res) => {
          expect(res.body).to.deep.include({ type: 'stock', ticker: 'ZZTEST', name: 'Test Asset Oy', exchange: null, isin: null, source: 'manual' })
        })
      })

      // A ticker known by the ticker lists shows its name without asking.
      cy.xpath(SELECTED_NAME).should('exist')
      cy.realPress('ArrowRight')
      cy.xpath(SELECTED_TICKER).should('exist')
      cy.realPress('Enter')
      cy.realPress(['Control', 'a'])
      cy.realType('NOKIA')
      cy.realPress('Enter')
      cy.contains('td', 'Nokia Oyj').should('exist')
      cy.xpath(SELECTED_NAME).should('not.exist')

      // Clean up: remove the stock change and the name.
      cy.realPress(['Control', 'x'])
      cy.contains('Delete').should('be.visible')
      cy.realPress('Enter')
      cy.contains('Asset value change:').should('not.exist')

      withToken((apiUrl, token, db) => {
        cy.request({ method: 'DELETE', url: `${apiUrl}/db/${db}/asset/stock/ZZTEST`, headers: { Authorization: `Bearer ${token}` } })
        cy.request({ url: `${apiUrl}/db/${db}/asset`, headers: { Authorization: `Bearer ${token}` } }).then((res) => {
          expect(res.body).to.deep.equal([])
        })
      })
    })
  })
})
