"""One source for the curriculums, stages and tool list used by both the PDF and the Markdown guide."""
# id, title, parts, what you learn, dates, checkpoint
CURRICULUMS = [
 (1, 'Understand it', 'Parts 1 and 2', '23--24 Dec', 'What the product is, who it helps, what encryption really adds, and how it answers the brief.',
  'You can explain Blind Queue to a stranger in one minute, without the word encryption, and then say what encryption adds.'),
 (2, 'Learn the engine and prove the hard part', 'Parts 3 and 4', '25--28 Dec', 'How a round works step by step, the mathematics behind the equal share, and a working toolchain.',
  'The share calculation has run on BSC testnet and its real cost is written down.'),
 (3, 'Run one full round', 'Part 5', '29 Dec--2 Jan', 'What usually breaks in confidential contracts, and one complete round on the public test network.',
  'A stranger with a block explorer can follow one full round from deposit to payout on BSC testnet.'),
 (4, 'Make it safe', 'Parts 6, 7 and 8', '3--6 Jan', 'The attackers, the controls, the library we build on, and what a real theft teaches.',
  'Every attack in the attack table has a test, and every test passes.'),
 (5, 'Make it usable', 'Parts 9 and 10', '3--10 Jan', 'The predicted outcomes, the architecture, and the screens people will touch.',
  'Three people who have never seen the project finish the demo without help.'),
 (6, 'Ship it', 'Parts 11 and 12', '11--14 Jan', 'What stands between this and real money, and how to present the work honestly.',
  'The entry is submitted on 14 January, one day early, and every link opens in a private window.'),
]
# id, title, owner, date, goal, input, steps, output, test, pass condition, level
S = [
 ('1.1','Read and say it back','Both','23 Dec','Both builders hold the same picture of the product.','This document, Parts 1 and 2.',['Read the one-page summary and Part 1.','Close the file and explain the idea aloud to your teammate.','Write down each question you could not answer.'],'A short list of open questions.','Your teammate scores the explanation against the summary page.','The explanation covers the problem, the equal share, what is hidden, and what encryption does not do.','MUST'),
 ('1.2','Ask three real people','Both','24 Dec','Find out whether the problem is real for anyone.','The story of Amara in Part 1.',['Pick three people who keep money in savings pools or have been stuck in a frozen platform.','Ask what happened the last time everyone wanted out. Do not pitch first.','Write their exact words, with permission.'],'Three short notes, kept private unless they agree.','Read the notes together.','At least one person describes the problem unprompted. If nobody does, say so in the entry and in the video.','MUST'),
 ('1.3','Settle eligibility and rules','B','24 Dec','No surprise at submission.','The HackQuest page and the contact address developer@zama.org.',['Ask about team size, country, and whether earlier code is allowed. The page does not state them.','Register both builders on HackQuest.'],'A written answer, or a note that none came.','Compare the answer with the checklist in Part 12.','Both builders are registered and no rule blocks the entry.','MUST'),
 ('2.1','Install the tools','Each builder','25 Dec','Both machines can build and test.','The tool list in this curriculum.',['Install every tool marked Required.','Run each check command and compare the version.','Install the contract packages.'],'A list of tool versions for each machine.','npx hardhat compile','The compile ends with no error.','MUST'),
 ('2.2','Run the reference tests','A','25 Dec','Know that the starting point works on your machine.','The contracts-reference folder.',['Run each test file.','Open the results folder and compare it with the measured tables in Part 10.'],'Your own results files.','npx hardhat test','13 tests pass.','MUST'),
 ('2.3','Make test wallets and get test BNB','Each builder, by hand','25--26 Dec','Money for transactions on the test network.','A new browser wallet used for nothing else.',['Create a new wallet. Never reuse one that holds real money.','Claim test BNB from the official faucet, and ask in its Discord if the site refuses you.','Store the deploy key in the Hardhat keystore by typing it yourself.'],'Two funded test wallets.','Look both addresses up on testnet.bscscan.com.','Each wallet shows at least 0.05 tBNB.','MUST'),
 ('2.4','Run the share calculation on BSC testnet','A','26--28 Dec','Retire the biggest risk first.','ShareBench from the reference contracts, funded wallet A.',['Add the BSC testnet network to the Hardhat config.','Deploy the test token and ShareBench.','Load R = 700 and C = 300, run the calculation, decrypt the result.','Record gas, cost units and the waiting time until decryption, ten times.'],'A table of ten live measurements.','The decrypted share, compared with 109.','The share is 109 each time and the transaction stays under the live limits of 20,000,000 cost units and 5,000,000 depth.','MUST'),
 ('3.1','Deploy the queue','A','29 Dec','The real contract is live on the test network.','Stage 2.4 finished.',['Deploy BlindQueue against the public cUSDCMock token.','Use short times for the demo pool: 5-minute rounds and 2-minute cooling.','Verify the source on the explorer.','Write every address in the project README.'],'Verified contract addresses.','Open the contract on the explorer.','The source is verified and the first round shows as Open.','MUST'),
 ('3.2','Deposit and request','A','30 Dec','Encrypted money goes in, an encrypted request is filed.','Test USDC, wrapped into cUSDCMock.',['Mint test USDC, approve and wrap it.','Send it with confidentialTransferAndCall.','Encrypt a request in a script and send it.','Decrypt your own balance.'],'Two confirmed transactions for each of three wallets.','Try to decrypt wallet 1 from wallet 2.','Your own balance is correct and the other wallet is refused.','MUST'),
 ('3.3','Close, compute, settle, withdraw','A','31 Dec--1 Jan','One full round.','Three wallets with open requests.',['Close the round, then compute it.','Wait out the cooling, settle each saver, withdraw.','Compare each payout with the plain calculation.'],'A list of transaction links for the whole round.','The worked example in Part 3, repeated on testnet.','Every payout matches the plain calculation to the last unit.','MUST'),
 ('3.4','Build the ordinary pool beside it','B','31 Dec--1 Jan','Judges can see the difference.','The same savers and the same cash.',['Write a small first come, first served pool.','Run the same five requests through it, large holder first.'],'A second deployed contract.','Compare the two sets of payouts.','The ordinary pool pays 300, 0, 0, 0 and Blind Queue pays everyone the same share.','MUST'),
 ('3.5','Decide what stays','Both','2 Jan','Protect the date.','The state of stages 3.1 to 3.4.',['If 3.3 is not finished, drop the freeze list and all of 4.3.','Write the decision down.'],'One written decision.','Read it back a day later.','Both builders agree on the final scope.','MUST'),
 ('4.1','Money adds up, always','A','3 Jan','No order of actions can break the accounts.','The random test and the invariant list in Part 6.',['Add every new feature to the random test.','Run at least 20 seeds.','Change one line on purpose and confirm that a test fails.'],'A log of 20 runs.','SEEDS=1,2,3 npx hardhat test test/random.test.ts','All seeds pass, and the deliberate fault is caught.','MUST'),
 ('4.2','Attack it','A','4 Jan','Every row of the attack table has a test.','The attack table in Part 6.',['Write one test for each row without one.','Swap roles and attack your teammate\'s work.'],'One test for each attack.','npx hardhat test test/attack.test.ts','Every attack fails, or its remaining risk is written down.','MUST'),
 ('4.3','Hidden freeze','A','5 Jan','A stolen account can be held without a public signal.','Guardian wallet, setFreezeList.',['Send a list of dummies on a fixed schedule.','Freeze a test thief and compare public events with an ordinary update.','Let the list expire and disclose it.'],'Two list updates that look alike from outside.','Ask your teammate to say which update held the thief.','The thief gets zero, pool cash does not move, and your teammate can only guess.','SHOULD'),
 ('4.4','Hand over the keys','B','6 Jan','No single person controls the pool.','Two signers, a multisig wallet that supports BSC testnet.',['Give the admin, guardian and operator roles to separate multisig wallets.','Remove the deployer from every role.'],'A table of roles and addresses.','Try an admin action from the deployer wallet.','The deployer is refused.','SHOULD'),
 ('5.1','Saver screens','B','3--6 Jan','A saver can finish the whole flow.','Contract addresses and the interface from Part 10.',['Build Home, Deposit, Request, Result and Withdraw.','Give each screen its loading, empty, error and success state.','Show the round in plain words with a countdown.'],'A local web app.','Complete one round using only the screens.','No step needs a script, on a laptop and on a phone.','MUST'),
 ('5.2','One-click judge mode','B','7--8 Jan','A judge sees the point in 30 seconds.','Prepared demo wallets on testnet only.',['One button runs the same crisis through both pools.','Show both results side by side.','Add attack buttons: ask for too much, claim twice, peek at another saver.'],'The judge page.','Time a person who has never seen it.','They can say what happened within 60 seconds.','MUST'),
 ('5.3','Put it online','B','8 Jan','A public link that works.','The finished web app.',['Deploy the web app to a hosting service.','Open it in a private window, with and without a wallet.','Set up a daily check that the page and the contract answer.'],'A public address.','Open it on a phone using mobile data.','It loads, and a visitor without a wallet still sees the comparison.','MUST'),
 ('5.4','Watch strangers use it','Both','9--10 Jan','Find what confuses people.','Three to five testers.',['Give them the link and one sentence. Then stay silent.','Write down where they stop.','Fix the three worst problems.'],'Notes and three fixes.','Repeat with one new tester.','Three testers finish without help.','MUST'),
 ('6.1','Write the README and docs','A','11 Jan','A judge can check every claim.','All results and links.',['State the problem, the demo link, what is real, what is simulated, what is missing.','Link every claim to a file or a transaction.'],'The finished README.','Follow it on a clean machine.','A stranger gets from clone to passing tests using only the README.','MUST'),
 ('6.2','Record the video','Both','12 Jan','Three minutes that show the product.','The demo script in Part 12.',['Rehearse twice with a timer.','Record the live product, not slides.','Watch it once with the sound off.'],'A video of 3:00 or less.','Show it to someone new and ask what the product does.','They answer correctly, and the length is 3:00 or less.','MUST'),
 ('6.3','Publish the thread','B','13 Jan','Meet the X requirement.','The video and two charts.',['Write a thread or an article.','State what is simulated and what is measured.'],'A public post.','Open the link while signed out.','The post is visible and links to the demo.','MUST'),
 ('6.4','Submit','Both','14 Jan','Done a day early.','Every link.',['Fill in the HackQuest form.','Check the four required links and the testnet addresses in a private window.','Save a copy of the form.'],'A submitted entry.','Your teammate opens every link.','The entry shows as submitted before 15 January 2027, 23:59 UTC.','MUST'),
]
STAGES = [dict(zip('id title owner date goal input steps output test passed level'.split(), s)) for s in S]
# name, version we used, need, Windows, macOS, check, why, status
TOOLS = [
 ('Git','2.55','Required','winget install Git.Git','brew install git','git --version','Keeps the history of the code and shares it between you.','used'),
 ('Node.js','24.22 (22.23.4 or newer works)','Required','winget install OpenJS.NodeJS.LTS','brew install node@24','node --version','Runs the contract tools and the web app.','used'),
 ('npm','11.19','Required','comes with Node.js','comes with Node.js','npm --version','Installs every package below.','used'),
 ('VS Code','1.151','Optional','winget install Microsoft.VisualStudioCode','brew install --cask visual-studio-code','code --version','An editor.','used'),
 ('GitHub CLI','2.86','Optional','winget install GitHub.cli','brew install gh','gh --version','Publishes the code. The person signs in, not the agent.','used'),
 ('Python','3.12 or newer','Required for the maths','winget install Python.Python.3.13','brew install python@3.13','python --version','Runs the theorem checks and the simulation.','used'),
 ('Tectonic','0.17','Optional','download from tectonic-typesetting.github.io','brew install tectonic','tectonic --version','Rebuilds the PDF from its LaTeX source.','used'),
]
CONTRACT_PKGS = [
 ('hardhat','3.25.0','Compiles, tests and deploys contracts'),
 ('@fhevm/hardhat-plugin-v3','0.14.2','Local stand-in for the Zama network, and cost metering'),
 ('@fhevm/sdk','0.14.10','Encrypts and decrypts inside tests'),
 ('@fhevm/solidity','0.14.9','Encrypted number types and operations for Solidity'),
 ('@openzeppelin/confidential-contracts','0.5.3','Confidential token standard, matching the public test token'),
 ('@openzeppelin/contracts','5.6.1','Roles and re-entry protection'),
 ('@nomicfoundation/hardhat-toolbox-viem','5.0.7','Test runner, network helpers, keystore, verification'),
 ('viem','2.58.15','Talks to the blockchain'),
 ('typescript','7.1.2','Language used by the tests'),
]
WEB_PKGS = [
 ('vite','8.4.5','Builds and serves the web app'),
 ('react, react-dom','19.3.1','Screens'),
 ('@zama-fhe/react-sdk','3.10.0','Encrypt and decrypt from React'),
 ('@zama-fhe/sdk','3.10.0','Core Zama library. Includes a bscTestnet preset'),
 ('@tanstack/react-query','5.108.9','Needed by the Zama React package'),
 ('wagmi','3.7.12','Connects browser wallets'),
 ('viem','2.58.15','Talks to the blockchain'),
 ('tailwindcss, @tailwindcss/vite','4.3.5','Styling'),
 ('@playwright/test','1.66.1','Tests the web app in a real browser'),
]
PY_PKGS = [('numpy','2.5.5','Simulation'),('sympy','1.14.0','Symbolic check'),('pymupdf','latest','Turns PDF pages into images for checking (optional)')]
