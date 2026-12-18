# Achievements

163 of them, in 9 sections. The page lists the ones a player has found, with how; the rest it only names, as clues, and 10 it keeps out of sight altogether until they are found. Those are in the last section here, so stop before it if you would rather find them yourself.

The rules are in `src/awards.js`: one line each, a name, a sentence and a test. This file is written from that list by `node tools/achievements-md.js > ACHIEVEMENTS.md`.

## First steps

| | Name | How | `id` |
| --- | --- | --- | --- |
| 🌊 | The first pour | Start a game. | `pour` |
| 🌼 | For starters | Get the opening flower. | `opening` |
| 👣 | Getting your feet wet | Place a pawn. | `pawn` |
| 🧮 | All accounted for | See a game through to the end of the count. | `count` |
| 🏅 | A good start | Win a game against the computer. | `win` |
| 🥈 | Silver lining | Lose a game against the computer. | `loss` |
| 📖 | By the book | Open How to play. | `rules` |
| 🎛️ | Adjustments | Change something in Settings. | `settings` |
| 🤝 | Company | Finish a two-player game. | `two` |
| 📅 | Pond of the day | Finish a daily game. | `daily` |
| 💌 | Word gets around | Copy a daily result. | `share` |
| 🔍 | Looking for something? | Open this page. | `album` |

## Winning and losing

| | Name | How | `id` |
| --- | --- | --- | --- |
| 🐣 | Ankle deep | Beat the computer on Beginner. | `lv1` |
| 🐸 | Knee deep | Beat the computer on Easy. | `lv2` |
| 🦢 | Waist deep | Beat the computer on Medium. | `lv3` |
| 🐢 | Neck deep | Beat the computer on Hard. | `lv4` |
| 🦦 | Off the deep end | Beat the computer on Expert. | `lv5` |
| 🐋 | Still waters run deep | Beat the computer on Master. | `lv6` |
| 🖐️ | High five | Win 5 games against the computer. | `w5` |
| 🔟 | Double digits | Win 10 games against the computer. | `w10` |
| 💿 | Silver jubilee | Win 25 games against the computer. | `w25` |
| 👑 | Golden jubilee | Win 50 games against the computer. | `w50` |
| 💯 | Century | Win 100 games against the computer. | `w100` |
| 🎩 | Hat trick | Win three in a row. | `s3` |
| 🎳 | On a roll | Win five in a row. | `s5` |
| 🔥 | Untouchable | Win ten in a row. | `s10` |
| 🙃 | It’s the pond’s fault | Lose three in a row. | `l3` |
| 🌷 | Back in bloom | Win after losing three in a row. | `back` |
| 🧹 | Clean sweep | Win all seven colors. | `sweep` |
| 🎁 | One for you | Win six colors to one. | `six` |
| 🛋️ | Comfortable | Win five colors to two. | `five` |
| 🤏 | Just enough | Win four colors to three. | `four` |
| 🏜️ | Drought | Lose seven colors to none. | `zero` |
| 🎈 | Less is more | Win with fewer flowers than the computer. | `fewer` |
| 🧺 | Quantity over quality | Lose with more flowers than the computer. | `more` |
| 🎯 | Not a petal wasted | Win with exactly four flowers in every color you took. | `exact` |
| 💐 | The whole bunch | Take all seven flowers of one color. | `seven` |
| 🦷 | A gap in your collection | Finish a game without a single flower of some color. | `gapcol` |
| ✨ | From thin air | Win a color you held none of when the count began. | `nothing` |
| 🌱 | Early bloomer | Hold four of two colors before the count begins. | `early` |
| 🏡 | Greenhouse | Hold four of three colors before the count begins. | `early3` |
| 💸 | Easy come, easy go | Lose the color of your opening flower. | `omen` |
| 💙 | Feeling blue | Finish a game without a single blue flower. | `blue` |
| 🥚 | Two dozen | Finish a game holding exactly two dozen flowers. | `dozen2` |
| ♟️ | Opening move | Win a game in which you placed first. | `first` |
| 💬 | The last word | Win a game in which you placed last. | `last` |
| 🌺 | The last petal | Win with the very last flower of the count. | `wire` |
| 🥀 | One petal short | Lose to the very last flower of the count. | `short` |
| 🔪 | Knife edge | Finish a game in which every color split four to three. | `knife` |

## The ruler

| | Name | How | `id` |
| --- | --- | --- | --- |
| 📏 | Too close to call | See the ruler come out. | `ruler` |
| 🐱 | By a whisker | Win a game that came down to a measurement. | `whisker` |
| 📐 | A matter of millimeters | Lose a game that came down to a measurement. | `mm` |
| ✂️ | Splitting hairs | Win a measurement by a hair. | `hair` |
| 🦝 | Robbed | Lose a game by a hair. | `robbed` |
| 📄 | Paper thin | Win a measurement by less than a millimeter. | `thin` |
| ⚖️ | Dead level | See two pawns measure exactly the same. | `level` |
| 🩺 | Second opinion | Win a game on a tie-break. | `tiebreak` |
| ☀️ | Clear as day | Finish a game with nothing too close to call. | `clear` |
| 🎭 | Measure for measure | See four flowers go to the ruler in one game. | `four-calls` |
| 👍 | Rule of thumb | Win every measurement in a game, with at least two. | `thumb` |
| 😎 | Who needs a ruler | Lose every measurement, at least two, and win the game anyway. | `noruler` |
| ✋ | Steady hand | Win 10 measurements. | `calls10` |
| 🧭 | Surveyor | Win 50 measurements. | `calls50` |
| 🐛 | Inchworm | Win measurements that add up to an inch (25.4 mm). | `inch` |
| 🦶 | Best foot forward | Win measurements that add up to a foot (304.8 mm). | `foot` |
| 🧗 | Cliffhanger | Play five games that came down to a measurement. | `cliff` |
| 🤺 | Settle it with a ruler | Finish a two-player game that came down to a measurement. | `2p-ruler` |

## Where you put it

| | Name | How | `id` |
| --- | --- | --- | --- |
| 🧱 | Wallflower | Place a pawn at the very edge of the pond. | `edge` |
| 🧿 | Eye of the pond | Place a pawn in the very middle of the pond. | `center` |
| ➗ | Split the difference | Place a pawn exactly halfway between its two flowers. | `mid` |
| 🐞 | Snug as a bug | Place a pawn right up against a flower. | `snug` |
| 🏹 | Long shot | Take two flowers from opposite sides of the pond. | `long` |
| 🚇 | Mind the gap | Squeeze a pawn between two flowers with barely room for it. | `gap` |
| 🍒 | Shoulder to shoulder | Place a pawn right beside one of your own. | `own` |
| 😬 | Personal space | Place a pawn right beside one of theirs. | `rival` |
| ⛵ | All on one side | Place all six of your pawns in one half of the pond. | `half` |
| 🍱 | Sampler | Take six different colors with your six pawns. | `sampler` |
| ☯️ | Two-tone | Take only two colors with your six pawns. | `two-tone` |
| 🚂 | One-track mind | Take the same color three pawns running. | `track` |
| 🐈 | Copycat | Take the color the other side just took. | `copy` |
| 🦜 | Echo | Copy the other side’s color three times in one game. | `echo` |
| 🧦 | Matching set | Take your opening flower’s color with your first pawn. | `set` |
| 🏊 | Last one in | Place the last pawn of the game. | `lastin` |
| ⚡ | Snap decision | Place a pawn within two seconds. | `snap` |
| 🧘 | Contemplative | Take more than two minutes over one pawn. | `ponder` |
| 🛍️ | Window shopping | Try five different pairs before settling on one. | `shop` |
| 🧈 | Butterfingers | Drop a pawn where it can’t go, three times in one turn. | `butter` |
| 🏨 | No room at the inn | Try a line a pawn won’t fit on. | `noroom` |
| 🚧 | Roadblock | Try a line with something in the way. | `block` |
| 🅱️ | Plan B | Tap a pawn for another pair in the same spot. | `planb` |
| 🐌 | Slow gardening | Spend more than fifteen minutes on one game. | `slow` |
| 🌬️ | No time to smell the flowers | Win having spent under thirty seconds placing your six pawns. | `fast` |
| 🌓 | Half the pond is plenty | Win with all six pawns in one half of the pond. | `halfwin` |
| 🍩 | Edge case | Win with every pawn well away from the middle. | `rim` |
| 🏝️ | Inner circle | Win with every pawn close to the middle. | `inner` |
| 🌈 | A little of everything | Win having taken six different colors with your six pawns. | `sampler-win` |

## The count

| | Name | How | `id` |
| --- | --- | --- | --- |
| ⏩ | Get on with it | Speed up the count. | `hurry` |
| 🕯️ | Slow burn | Watch ten whole counts at the slow pace. | `slowburn` |
| 🏋️ | Heavy lifting | Have one pawn gather 7 flowers in the count. | `lift` |
| 🗿 | Purely decorative | Have a pawn gather nothing in the count. | `decor` |
| 🙌 | Many hands | Have all six pawns gather something in the count. | `hands` |
| 🌾 | Harvest | Gather 17 of the flowers left for the count. | `harvest` |
| 🤲 | Even-handed | Split the flowers left for the count exactly in half. | `even` |
| 🚦 | Gridlock | Run out of clear lines before the pawns run out. | `stuck` |
| ⏸️ | As you were | Leave in the middle of a count and come back to it. | `asyouwere` |

## The daily game

| | Name | How | `id` |
| --- | --- | --- | --- |
| 🥇 | First try | Win a daily game on the first try. | `d-first` |
| 🎖️ | Reliable | Win five daily games on the first try. | `d-first5` |
| 🍀 | Second time lucky | Lose a daily game, then win the same pond. | `d-second` |
| 🦴 | Dog with a bone | Start the same day’s pond five times. | `d-try5` |
| ☕ | Regular | Finish the daily game three days running. | `d-3` |
| 🗓️ | A week of ponds | Finish the daily game seven days running. | `d-7` |
| 🌙 | A month of ponds | Finish the daily game thirty days running. | `d-30` |
| 🔖 | Ten ponds | Finish the daily game on ten different days. | `d-n10` |
| 📚 | Fifty ponds | Finish the daily game on fifty different days. | `d-n50` |
| 🔔 | Town crier | Copy your result on five different days. | `share5` |
| 📬 | Special delivery | Send a result with Send to… | `send` |
| 🤗 | Good sport | Share a game you lost. | `sport` |

## Days and hours

| | Name | How | `id` |
| --- | --- | --- | --- |
| 🌅 | Morning dew | Finish a game between five and seven in the morning. | `dawn` |
| 🦉 | Night bloomer | Finish a game between midnight and four. | `night` |
| 👔 | Sunday best | Win a game on a Sunday. | `sunday` |
| 📆 | Seven for seven | Win on every day of the week. | `week` |
| 🕳️ | The missing day | Finish a game on the 29th of February. | `leap` |
| 🎆 | Fresh water | Finish a game on New Year’s Day. | `newyear` |
| 💝 | Be mine | Win the pink flowers on the 14th of February. | `valentine` |
| 🃏 | April fool | Lose a game on the 1st of April. | `fool` |
| 🎃 | Things that go bump | Finish a game after dark on the 31st of October. | `halloween` |
| 🌕 | Moonlit pond | Finish a game on the night of a full moon. | `moon` |
| 🌑 | Dark water | Finish a game on the night of a new moon. | `newmoon` |
| 🌠 | Make a wish | Finish a game at 11:11. | `wish` |
| 🎣 | Hooked | Finish three games in one day. | `hooked` |
| 🐟 | Gone fishing | Finish ten games in one day. | `fishing` |
| 👋 | Long time no see | Come back after a week away. | `away` |
| 💤 | Where were we? | Carry on a game you left twelve hours ago or more. | `wherewerewe` |

## Collections

| | Name | How | `id` |
| --- | --- | --- | --- |
| 🌹 | Seeing red | Win the red flowers in ten games. | `c-red` |
| 🦆 | Like a duck to water | Win the teal flowers in ten games. | `c-teal` |
| 🕊️ | Olive branch | Win the olive flowers in ten games. | `c-olive` |
| 🍊 | Freshly squeezed | Win the orange flowers in ten games. | `c-orange` |
| 🌸 | In the pink | Win the pink flowers in ten games. | `c-pink` |
| 🍇 | Purple patch | Win the purple flowers in ten games. | `c-purple` |
| 🐳 | Out of the blue | Win the blue flowers in ten games. | `c-blue` |
| 🎨 | Full spectrum | Win every color at least once. | `spectrum` |
| 🌻 | Green fingers | Gather 250 flowers. | `f250` |
| 🏵️ | Botanical garden | Gather 1,000 flowers. | `f1000` |
| 🏦 | Pawnbroker | Place 100 pawns. | `p100` |
| 🏰 | Rank and file | Place 500 pawns. | `p500` |
| 🎒 | Settling in | Finish 10 games. | `g10` |
| 🧓 | Old hand | Finish 50 games. | `g50` |
| 🏛️ | Part of the scenery | Finish 100 games. | `g100` |
| 🗃️ | Collector | Find 10 achievements. | `a10` |
| 🧳 | Quite a collection | Find 25 achievements. | `a25` |
| 🏆 | Halfway to somewhere | Find 50 achievements. | `a50` |
| 🌟 | Everything but the pond | Find 100 achievements. | `a100` |
| 🌵 | Late bloomer | Find three achievements in one game after your fiftieth. | `late` |

## Odd ones

Kept secret on the page until found.

| | Name | How | `id` |
| --- | --- | --- | --- |
| 🚪 | Knock knock | Tap the name on the title seven times. | `knock` |
| 🎤 | Is this thing on? | Turn the sound off and straight back on. | `mic` |
| 🔄 | A fresh angle | Turn the screen around in the middle of a game. | `turn` |
| 🤫 | Quiet as a pond | Finish a game with the sound off. | `quiet` |
| 🔁 | From the top | Start a game over three times running. | `again` |
| 🙇 | Humility | Lose to the computer on Beginner. | `humble` |
| 😴 | Give it a rest | Start the same day’s pond ten times. | `d-try10` |
| 😤 | Confidence | Play your very first game against Master. | `confident` |
| 🌡️ | Thermostat | Change the computer’s level five times without playing. | `thermo` |
| 🥊 | Best of three | See the same side win three two-player games running. | `rematch` |

## The fine print

Where a line above says something loosely, this is what its rule checks. Distances are millimeters on the real mat, where flowers land within 232 mm of the middle of the pond.

| Where it says | The rule checks |
| --- | --- |
| at the very edge of the pond | the middle of the pawn is 205 mm or more from the middle of the pond |
| in the very middle | within 10 mm of it |
| exactly halfway | within 0.5 mm of the midpoint, on a line with at least 20 mm of it to choose from |
| right up against a flower | touching one that is still on the pond |
| opposite sides of the pond | the two flowers are 400 mm or more apart |
| barely room for it | the line has 2 mm or less to spare |
| right beside a pawn | their middles are within 22.87 mm (two pawns touch at 18.87) |
| well away from the middle, close to the middle | all six pawns 120 mm or more out; all six within 115 mm |
| one half of the pond | all six pawns on one side of some straight line through the middle |
| by a hair | by less than 0.05 mm, which is also when a shared result says so |
| came down to a measurement | handing that one measured flower to the other side would have changed who won |
| the night of a full moon, of a new moon | between six in the evening and six in the morning, within a day of one, going by the average length of the month |
| in a row, running | against the computer; a two-player game in between neither counts nor breaks it |
