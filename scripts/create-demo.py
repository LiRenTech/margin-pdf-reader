from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase.pdfmetrics import stringWidth
from pathlib import Path

OUTPUT = Path(__file__).resolve().parents[1] / 'public/assets/welcome.pdf'
c = canvas.Canvas(str(OUTPUT), pagesize=(612, 792), pageCompression=1)
c.setTitle('The Art of Deliberate Reading')
c.setAuthor('Margin / Yuejian')
heading, ink, muted = HexColor('#4f4f4f'), HexColor('#3c3c3c'), HexColor('#999999')

def text(x,y,value,font='Helvetica',size=10,color=ink):
    c.setFillColor(color); c.setFont(font,size); c.drawString(x,y,value)

def paragraph(value,y,width=468,font='Times-Roman',size=12,leading=19):
    words=value.split(); line=''
    for word in words:
        candidate=(line+' '+word).strip()
        if stringWidth(candidate,font,size)>width:
            text(72,y,line,font,size); y-=leading; line=word
        else: line=candidate
    if line: text(72,y,line,font,size); y-=leading
    return y

def frame(number,section):
    text(72,748,'M A R G I N   /   R E A D I N G   N O T E S',size=7,color=muted)
    text(446,748,'VOL. 01   /   2026',size=7,color=muted)
    c.setStrokeColor(HexColor('#e1e1e1'));c.setLineWidth(.5);c.line(72,731,540,731)
    c.line(72,53,540,53)
    text(72,35,'A small guide to reading with intention',size=7,color=muted)
    text(503,35,f'0{number} / 03',size=7,color=muted)
    c.bookmarkPage(section)
    c.addOutlineEntry(section,section,0,False)

frame(1,'01 - The art of deliberate reading')
text(72,690,'LESS SCROLLING. MORE UNDERSTANDING.',size=8,color=heading)
text(70,641,'The art of',font='Times-Roman',size=40,color=heading)
text(70,596,'deliberate reading.',font='Times-Italic',size=40,color=heading)
paragraph('A quiet invitation to slow down, notice what matters, and leave a little of yourself in the margins.',558,font='Times-Italic',size=14,leading=21)
text(72,493,'FIELD NOTES',size=7,color=muted)
text(163,493,'6 MIN READ',size=7,color=muted)
text(263,493,'READ  /  REFLECT  /  CONNECT',size=7,color=muted)
c.setStrokeColor(HexColor('#e1e1e1'));c.line(72,474,540,474)
text(72,438,'01',size=10,color=muted)
text(105,437,'Reading is a conversation',font='Times-Roman',size=20,color=heading)
y=paragraph('A book is not a container we empty into our minds. It is an invitation to think alongside another person. When we pause, question, and return to a sentence, we begin to make that conversation our own.',404)
y=paragraph('The most useful mark is not always the brightest one. Sometimes it is a small question beside a paragraph, a line connecting two ideas, or a note that begins with: this reminds me of...',y-12)
c.setFillColor(HexColor('#f2f2f2'));c.roundRect(72,190,468,68,3,fill=1,stroke=0)
c.setStrokeColor(HexColor('#9f9f9f'));c.setLineWidth(2);c.line(88,204,88,244)
text(104,232,'Read with a pencil in your mind,',font='Times-Italic',size=17,color=heading)
text(104,209,'and a question in the margin.',font='Times-Italic',size=17,color=heading)
paragraph('Try it here: highlight a sentence that stays with you. Circle a phrase. Add one thought of your own. Your notes belong to the reading, but the original page stays untouched.',160,size=11,leading=18)
c.showPage()

frame(2,'02 - Three ways to leave a trace')
text(72,682,'02',size=10,color=muted)
text(72,640,'Three ways to leave a trace',font='Times-Roman',size=29,color=heading)
paragraph('Good annotations help you find your way back to an idea. They do not need to be elaborate; they only need to be meaningful to you.',606,size=13,leading=21)
sections=[('HIGHLIGHT','Keep the sentence, not the whole page.','Choose a line that captures a claim, an unexpected detail, or an idea you want to remember. A small selection is easier to revisit than a page covered in color.'),('DRAW','Let a shape carry your attention.','Circle a term you want to look up. Draw an arrow between related passages. Underline a useful distinction. A simple mark can capture a connection faster than a sentence.'),('COMMENT','Give your future self a clue.','Write why the passage matters. Ask a question, suggest a counterexample, or connect it to something you already know. The best note preserves the thought you might otherwise forget.')]
y=522
for label,title,body in sections:
    text(72,y,label,size=8,color=muted)
    text(72,y-29,title,font='Times-Italic',size=19,color=heading)
    paragraph(body,y-55,size=12,leading=19)
    y-=148
c.showPage()

frame(3,'03 - Return to your thoughts')
text(72,682,'03',size=10,color=muted)
text(72,640,'Return to your thoughts',font='Times-Roman',size=31,color=heading)
y=paragraph('Understanding grows when we return. A note made yesterday may reveal a pattern today. Give yourself a moment, after reading, to review the traces you have left behind.',598,size=13,leading=21)
y=paragraph('Look for a recurring question. Notice two passages that disagree. Choose one idea worth testing in your own work. Reading becomes useful when it changes what you notice or what you do next.',y-18,size=13,leading=21)
text(72,406,'A simple reflection',font='Times-Italic',size=24,color=heading)
for y,n,t in [(365,'01','What is one idea I want to remember?'),(302,'02','What do I still disagree with or wonder about?'),(239,'03','Where could I use this idea?')]:
    text(72,y,n,size=9,color=muted);text(102,y,t,font='Times-Roman',size=13)
    c.setStrokeColor(HexColor('#e2e2e2'));c.setLineWidth(.5);c.line(102,y-27,540,y-27)
text(72,123,'The page ends. The conversation continues.',font='Times-Italic',size=20,color=heading)
c.showPage();c.save()
print(OUTPUT)
